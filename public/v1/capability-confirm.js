/**
 * Cost-confirmation modals for browser-metered capabilities.
 *
 * confirmTopUp(cents)               — simple "add $X to balance?" dialog
 * confirmCapability(client, name)   — fetches a cost quote then shows breakdown
 */

function formatCents(cents) {
  if (cents === 0) return '$0.00'
  return '$' + (cents / 100).toFixed(cents < 10 ? 4 : 2)
}

function buildModal(capability, quote, labels = {}) {
  const label = labels[capability]
    || capability.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())

  const el = document.createElement('div')
  el.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,0.5)'
  el.innerHTML = `
    <div style="background:#fff;border:3px solid #000;width:100%;max-width:380px;margin:1rem;font-family:monospace">
      <div style="background:#000;padding:12px 16px">
        <p style="color:#facc15;font-weight:900;font-size:11px;letter-spacing:.1em;text-transform:uppercase;margin:0">Confirm Action</p>
      </div>
      <div style="padding:20px 16px">
        <p style="font-weight:900;font-size:15px;text-transform:uppercase;letter-spacing:.05em;margin:0 0 16px">${label}</p>
        <table style="width:100%;border-collapse:collapse;font-size:13px">
          <tr>
            <td style="padding:4px 0;color:#6b7280">Provider cost</td>
            <td style="padding:4px 0;text-align:right;font-weight:700">${formatCents(quote.raw_cost_cents)}</td>
          </tr>
          <tr>
            <td style="padding:4px 0;color:#6b7280">Service fee</td>
            <td style="padding:4px 0;text-align:right;font-weight:700">${formatCents(quote.markup_cents)}</td>
          </tr>
          <tr>
            <td colspan="2" style="padding:4px 0"><div style="border-top:2px solid #000;margin:6px 0"></div></td>
          </tr>
          <tr>
            <td style="padding:4px 0;font-weight:900;text-transform:uppercase;letter-spacing:.05em">Total</td>
            <td style="padding:4px 0;text-align:right;font-weight:900;font-size:15px">${formatCents(quote.total_charged_cents)}</td>
          </tr>
        </table>
      </div>
      <div style="display:flex;gap:8px;padding:0 16px 16px">
        <button data-action="cancel" style="flex:1;padding:10px;border:2px solid #000;background:#fff;font-family:monospace;font-weight:900;font-size:13px;text-transform:uppercase;cursor:pointer">Cancel</button>
        <button data-action="confirm" style="flex:1;padding:10px;border:2px solid #000;background:#facc15;font-family:monospace;font-weight:900;font-size:13px;text-transform:uppercase;cursor:pointer">Confirm</button>
      </div>
    </div>
  `
  return el
}

export function confirmTopUp(cents) {
  const amount = '$' + (cents / 100).toFixed(2)

  return new Promise(resolve => {
    const el = document.createElement('div')
    el.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,0.5)'
    el.innerHTML = `
      <div style="background:#fff;border:3px solid #000;width:100%;max-width:380px;margin:1rem;font-family:monospace">
        <div style="background:#000;padding:12px 16px">
          <p style="color:#facc15;font-weight:900;font-size:11px;letter-spacing:.1em;text-transform:uppercase;margin:0">Confirm Top-Up</p>
        </div>
        <div style="padding:20px 16px">
          <p style="font-weight:900;font-size:15px;text-transform:uppercase;letter-spacing:.05em;margin:0 0 8px">Add ${amount} to your balance?</p>
          <p style="color:#6b7280;font-size:12px;margin:0">Your card will be charged ${amount}. Credits are non-refundable once used.</p>
        </div>
        <div style="display:flex;gap:8px;padding:0 16px 16px">
          <button data-action="cancel" style="flex:1;padding:10px;border:2px solid #000;background:#fff;font-family:monospace;font-weight:900;font-size:13px;text-transform:uppercase;cursor:pointer">Cancel</button>
          <button data-action="confirm" style="flex:1;padding:10px;border:2px solid #000;background:#facc15;font-family:monospace;font-weight:900;font-size:13px;text-transform:uppercase;cursor:pointer">Pay ${amount}</button>
        </div>
      </div>
    `
    document.body.appendChild(el)
    const cleanup = result => { el.remove(); resolve(result) }
    el.querySelector('[data-action="confirm"]').addEventListener('click', () => cleanup(true))
    el.querySelector('[data-action="cancel"]').addEventListener('click',  () => cleanup(false))
    el.addEventListener('click', e => { if (e.target === el) cleanup(false) })
  })
}

export async function confirmCapability(client, capability, labels = {}) {
  const quote = await client.quote(capability)
  if (quote.total_charged_cents === 0) return true

  return new Promise(resolve => {
    const modal = buildModal(capability, quote, labels)
    document.body.appendChild(modal)
    const cleanup = result => { modal.remove(); resolve(result) }
    modal.querySelector('[data-action="confirm"]').addEventListener('click', () => cleanup(true))
    modal.querySelector('[data-action="cancel"]').addEventListener('click',  () => cleanup(false))
    modal.addEventListener('click', e => { if (e.target === modal) cleanup(false) })
  })
}
