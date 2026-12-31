// The covers a page is offered without a picture of one's own, as they are
// stored. In a file of their own since spec 037: both frontends offer them.
// The server lists the same for agents (server/covers.go, held to this list by
// TestCoverPresetsMatchUI).

export const COVER_GRADIENTS = [
  // Light → dark (left → right): the page icon docks at the LEFT edge, so the
  // pale end sits behind it and keeps emoji/dark icons readable.
  'gradient:linear-gradient(120deg,#4fa872,#2f7d4f)',
  'gradient:linear-gradient(120deg,#6aa9e0,#3b6fb5)',
  'gradient:linear-gradient(120deg,#e0c56a,#b58a3b)',
  'gradient:linear-gradient(120deg,#b07de0,#7d4fb0)',
  'gradient:linear-gradient(120deg,#e0846a,#c4554d)',
  'gradient:linear-gradient(120deg,#6ad0d0,#3ba0a8)',
  // W96: more choice — soft two- and three-tone blends (aurora, sunset, sea),
  // still light to dark so the page emoji on the left docks legibly. On the
  // server side validCover lets any pure gradient through.
  'gradient:linear-gradient(120deg,#ffd3a5,#fd6585)',
  'gradient:linear-gradient(120deg,#a8edea,#5b86e5)',
  'gradient:linear-gradient(120deg,#f6d365,#fda085)',
  'gradient:linear-gradient(120deg,#d4fc79,#4a934a)',
  'gradient:linear-gradient(120deg,#e0c3fc,#8e63c9)',
  'gradient:linear-gradient(120deg,#f5efe6,#b8a389)',
  'gradient:linear-gradient(120deg,#fbc2eb,#a18cd1)',
  'gradient:linear-gradient(120deg,#fddb92,#d1858c)',
  'gradient:linear-gradient(120deg,#9be2d5,#2c7a7b)',
  'gradient:linear-gradient(120deg,#c9d6ff,#5c6bc0)',
  'gradient:linear-gradient(135deg,#ffecd2,#fcb69f 55%,#e0846a)',
  'gradient:linear-gradient(135deg,#a1c4fd,#c2e9fb 45%,#6aa9e0)',
  // Saturated, and on purpose: everything above is a soft blend, so a page that
  // wants to shout had nothing to reach for. The site's own beam colours.
  'gradient:linear-gradient(120deg,#ff2d60,#ff8a2d 25%,#ffd12d 45%,#22c55e 62%,#3b82f6 80%,#9333ea)',
  'gradient:linear-gradient(120deg,#22c55e,#3b82f6 55%,#9333ea)',
  'gradient:linear-gradient(120deg,#ffd12d,#ff8a2d 45%,#ff2d60)',
  'gradient:linear-gradient(120deg,#22d3ee,#3b82f6 50%,#9333ea)',
];
