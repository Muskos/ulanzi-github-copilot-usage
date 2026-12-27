let form = null;
const statusEl = document.getElementById('status');
form = document.getElementById('property-inspector');

function syncCustomRow() {
  const personal = form.elements.source.value === 'billing';
  document.getElementById('planRow').style.display = personal ? 'flex' : 'none';
  document.getElementById('customRow').style.display = personal && form.elements.plan.value === 'custom' ? 'flex' : 'none';
}

function load(param) {
  if (param && Object.keys(param).length) Utils.setFormValue(param, form);
  syncCustomRow();
}

$UD.connect();
$UD.onConnected(() => {
  statusEl.textContent = 'Connected';
  statusEl.style.opacity = '.6';
  form.addEventListener('input', Utils.debounce(() => {
    syncCustomRow();
    $UD.sendParamFromPlugin(Utils.getFormValue(form));
    statusEl.textContent = 'Saved';
  }, 600));
});
$UD.onClose && $UD.onClose(() => { statusEl.textContent = 'Disconnected from Ulanzi Studio'; });
$UD.onError && $UD.onError(() => { statusEl.textContent = 'Connection error'; });

// Saved values arrive via add and paramfromapp; listen to both so none is missed.
$UD.onAdd((jsn) => load(jsn && jsn.param));
$UD.onParamFromApp((jsn) => load(jsn && jsn.param));
syncCustomRow();
