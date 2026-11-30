/* eslint-disable no-control-regex -- these patterns match terminal control codes on purpose */
const ESCAPES =
  /\u001b(?:\[[0-?]*[ -/]*[@-~]?|[\]PX^_][^\u0007\u001b\u009c]*[\u0007\u009c]?|[ -/]*[0-~]?)|\u009b[0-?]*[ -/]*[@-~]?|[\u0090\u0098\u009d\u009e\u009f][^\u0007\u001b\u009c]*[\u0007\u009c]?/g;
const CONTROLS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g;
/* eslint-enable no-control-regex */

/**
 * Text from ComfyUI or the model without terminal escape sequences and control characters (newlines and tabs kept),
 * for everything this extension draws itself: pi's default tool renderer strips them, its selector and notices do not.
 */
export function plain(text: string): string {
  return text.replace(ESCAPES, '').replace(CONTROLS, '');
}
