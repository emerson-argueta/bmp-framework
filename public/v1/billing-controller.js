/**
 * Stimulus billing controller for browser-metered-proxy.
 *
 * Drop into any app that uses Stimulus + bmp/proxy-client.
 * Requires Stripe.js loaded on demand (no preload needed).
 *
 * HTML targets:
 *   balance, balanceNote, usageBody, usageCards,
 *   totalCalls, totalSpent, addAmount, addStatus,
 *   savedCardSection, savedCardLabel, newCardSection, devSection
 *
 * Usage:
 *   import BillingController from 'bmp/billing-controller'
 *   app.register('billing', BillingController)
 *
 * Customise the proxy client by setting data-billing-proxy-url-value on the
 * controller element, or override createClient() by subclassing.
 */
import { Controller } from '@hotwired/stimulus'
import { confirmTopUp } from './capability-confirm.js'
import { createClient, getProxyBaseUrl } from './proxy-client.js'

export default class extends Controller {
  static targets = [
    'balance', 'balanceNote',
    'usageBody', 'usageCards', 'totalCalls', 'totalSpent',
    'addAmount', 'addStatus',
    'savedCardSection', 'savedCardLabel',
    'newCardSection',
    'devSection',
  ]

  static values = { proxyUrl: String }

  #logs = []
  #client = null
  #stripe = null
  #cardElement = null
  #publishableKey = null
  #hasSavedMethod = false

  async connect() {
    await this.refresh()
  }

  async refresh() {
    try {
      this.#client = createClient({
        baseUrl: this.proxyUrlValue || getProxyBaseUrl(),
      })

      const [bal, usage, pms] = await Promise.all([
        this.#client.invoke('get_balance', {}),
        this.#client.invoke('get_usage_logs', { limit: 50 }),
        this.#client.invoke('get_payment_methods', {}),
      ])

      this.balanceTarget.textContent = '$' + bal.balance_dollars.toFixed(2)

      this.totalCallsTarget.textContent = usage.total_calls.toLocaleString()
      this.totalSpentTarget.textContent = '$' + usage.total_charged_dollars.toFixed(4)
      this.#logs = usage.logs || []
      this.renderRows()

      this.#hasSavedMethod = pms.has_saved_method
      await this.setupPaymentSection(pms)
    } catch (e) {
      console.error('[bmp/billing]', e)
      this.balanceTarget.textContent = 'Error'
    }
  }

  async setupPaymentSection(pms) {
    this.#publishableKey = pms.publishable_key || null

    if (!this.#publishableKey) {
      this.balanceNoteTarget.textContent = 'Dev credits — no real charges'
      this.devSectionTarget.classList.remove('hidden')
      return
    }

    this.balanceNoteTarget.textContent = ''

    if (pms.has_saved_method) {
      const card = pms.payment_methods.find(m => m.is_default) || pms.payment_methods[0]
      const brand = card.brand.charAt(0).toUpperCase() + card.brand.slice(1)
      this.savedCardLabelTarget.textContent = `${brand} ••••${card.last4}  ${card.exp_month}/${card.exp_year}`
      this.savedCardSectionTarget.classList.remove('hidden')
    } else {
      await this.mountStripeElements()
      this.newCardSectionTarget.classList.remove('hidden')
    }
  }

  async mountStripeElements() {
    if (this.#cardElement) return
    if (!window.Stripe) await this.#loadStripeJs()
    this.#stripe = window.Stripe(this.#publishableKey)
    const elements = this.#stripe.elements()
    this.#cardElement = elements.create('card', {
      style: {
        base:    { fontFamily: 'monospace', fontSize: '14px', color: '#000' },
        invalid: { color: '#dc2626' },
      },
    })
    this.#cardElement.mount('#stripe-card-element')
  }

  #loadStripeJs() {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = 'https://js.stripe.com/v3/'
      s.onload = resolve
      s.onerror = reject
      document.head.appendChild(s)
    })
  }

  showNewCardForm() {
    this.savedCardSectionTarget.classList.add('hidden')
    this.mountStripeElements().then(() => {
      this.newCardSectionTarget.classList.remove('hidden')
    })
  }

  async topUpSaved() {
    const cents = this.#amountCents()
    if (!cents) return
    if (!await confirmTopUp(cents)) return
    this.#setStatus('Processing…', false)
    try {
      const result = await this.#client.invoke('create_payment_intent_saved', { amount_cents: cents })
      this.balanceTarget.textContent = '$' + result.balance_dollars.toFixed(2)
      this.#setStatus(`$${(cents / 100).toFixed(2)} added successfully!`, false)
      await this.#refreshUsage()
    } catch (e) {
      this.#setStatus(this.#paymentError(e), true)
    }
  }

  async topUpNewCard() {
    const cents = this.#amountCents()
    if (!cents) return
    if (!await confirmTopUp(cents)) return
    this.#setStatus('Creating payment…', false)
    try {
      const pi = await this.#client.invoke('create_payment_intent', { amount_cents: cents })
      this.#setStatus('Confirming payment…', false)
      const { error, paymentIntent } = await this.#stripe.confirmCardPayment(
        pi.client_secret,
        { payment_method: { card: this.#cardElement } }
      )
      if (error) throw new Error(error.message)
      this.#setStatus('Crediting balance…', false)
      const result = await this.#client.invoke('add_credits', {
        amount_cents:      cents,
        payment_intent_id: paymentIntent.id,
      })
      this.balanceTarget.textContent = '$' + result.balance_dollars.toFixed(2)
      this.#setStatus(`$${(cents / 100).toFixed(2)} added successfully!`, false)
      await this.refresh()
    } catch (e) {
      this.#setStatus(this.#paymentError(e), true)
    }
  }

  async addCreditsDev(e) {
    e.preventDefault()
    const cents = this.#amountCents()
    if (!cents) return
    this.#setStatus('Adding…', false)
    try {
      const result = await this.#client.invoke('add_credits', { amount_cents: cents })
      this.addAmountTarget.value = ''
      this.balanceTarget.textContent = '$' + result.balance_dollars.toFixed(2)
      this.#setStatus('', false)
      await this.#refreshUsage()
    } catch (e) {
      this.#setStatus('Failed: ' + e.message, true)
    }
  }

  async #refreshUsage() {
    const usage = await this.#client.invoke('get_usage_logs', { limit: 50 })
    this.totalCallsTarget.textContent = usage.total_calls.toLocaleString()
    this.totalSpentTarget.textContent = '$' + usage.total_charged_dollars.toFixed(4)
    this.#logs = usage.logs || []
    this.renderRows()
  }

  renderRows() {
    const fmt = cents => '$' + (cents / 100).toFixed(4)
    const empty = this.#logs.length === 0

    this.usageBodyTarget.innerHTML = empty
      ? '<tr><td colspan="7" class="px-6 py-4 text-gray-400 text-sm">No paid calls yet</td></tr>'
      : this.#logs.map(l => {
          const date = l.invoked_at
            ? new Date(l.invoked_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
            : '—'
          const sc = l.status === 'success' ? 'text-green-700 font-bold' : 'text-red-600 font-bold'
          return `<tr class="border-t-2 border-black">
            <td class="px-6 py-2 font-mono text-sm uppercase">${l.capability}</td>
            <td class="px-6 py-2 text-sm text-gray-500">${l.provider || '—'}</td>
            <td class="px-6 py-2 text-sm text-gray-500">${fmt(l.raw_cost_cents)}</td>
            <td class="px-6 py-2 text-sm text-gray-500">${fmt(l.markup_cents)}</td>
            <td class="px-6 py-2 text-sm font-bold">${fmt(l.total_charged_cents)}</td>
            <td class="px-6 py-2 text-sm ${sc}">${l.status}</td>
            <td class="px-6 py-2 text-sm text-gray-500">${date}</td>
          </tr>`
        }).join('')

    this.usageCardsTarget.innerHTML = empty
      ? '<div class="px-4 py-4 text-gray-400 text-sm">No paid calls yet</div>'
      : this.#logs.map(l => {
          const date = l.invoked_at
            ? new Date(l.invoked_at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
            : '—'
          const sc = l.status === 'success' ? 'text-green-700 font-bold' : 'text-red-600 font-bold'
          return `<div class="px-4 py-3">
            <div class="flex items-start justify-between gap-2 mb-1">
              <span class="font-mono text-sm font-bold uppercase">${l.capability}</span>
              <span class="text-sm font-black">${fmt(l.total_charged_cents)}</span>
            </div>
            <div class="flex items-center justify-between text-xs text-gray-500">
              <span>${l.provider || '—'} &middot; ${fmt(l.raw_cost_cents)} + ${fmt(l.markup_cents)}</span>
              <span class="${sc} text-xs">${l.status}</span>
            </div>
            <div class="text-xs text-gray-400 mt-0.5">${date}</div>
          </div>`
        }).join('')
  }

  #paymentError(e) {
    if (e.code === 'beta_mode' || e.message?.includes('beta')) {
      return 'Top-ups are not available yet — contact us for beta access.'
    }
    return 'Payment failed: ' + e.message
  }

  #amountCents() {
    const cents = Math.round(parseFloat(this.addAmountTarget.value) * 100)
    if (!cents || cents <= 0) {
      this.#setStatus('Enter an amount', true)
      return null
    }
    return cents
  }

  #setStatus(msg, isError) {
    this.addStatusTarget.textContent = msg
    this.addStatusTarget.className = 'text-xs mt-3 font-bold ' + (isError ? 'text-red-600' : 'text-gray-500')
  }
}
