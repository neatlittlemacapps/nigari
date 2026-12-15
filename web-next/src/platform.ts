// Whether the keyboard is a Mac's (⌘ where others have Ctrl). Its own module
// so a screen outside the editor's chunk (the comments panel's "⌘↵ to send")
// can read it without pulling the editor into the first load.
export const IS_MAC = typeof navigator !== 'undefined' && /Mac|iP(hone|ad|od)/.test(navigator.platform);
