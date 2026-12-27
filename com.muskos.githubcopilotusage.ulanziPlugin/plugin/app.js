const KEYS = {};
$UD.connect('com.muskos.copilot.usage');

function ensure(jsn) {
  if (!KEYS[jsn.context]) KEYS[jsn.context] = new CopilotKey(jsn.context);
  return KEYS[jsn.context];
}

// Key placed on the deck, or saved settings reloaded by the host.
$UD.onAdd((jsn) => { const k = ensure(jsn); k.setSettings(jsn.param || {}); });
$UD.onParamFromApp((jsn) => ensure(jsn).setSettings(jsn.param || {}));
// Property Inspector edited a value.
$UD.onParamFromPlugin((jsn) => ensure(jsn).setSettings(jsn.param || {}));

$UD.onSetActive((jsn) => KEYS[jsn.context] && KEYS[jsn.context].setActive(jsn.active));
$UD.onRun((jsn) => ensure(jsn).onPress()); // press = refresh now

$UD.onClear((jsn) => {
  for (const item of jsn.param || []) {
    const ctx = item.context || $UD.encodeContext(item);
    if (KEYS[ctx]) { KEYS[ctx].destroy(); delete KEYS[ctx]; }
  }
});
