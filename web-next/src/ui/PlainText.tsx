// Text as it is stored, its lines and spaces kept (spec 037, T028): what is in
// a template, as its Markdown. Nothing in it is drawn as more than text. A
// line wider than its place goes on below.
//
// Owns its look: no className or style from where it is used.

export function PlainText({ text }: { text: string }) {
  return <pre className="m-0 font-mono text-sm leading-body break-words whitespace-pre-wrap text-text-default">{text}</pre>;
}
