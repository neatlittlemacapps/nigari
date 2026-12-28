// A timeline's scale (spec 036, R4): how wide a day is drawn, kept on the view
// as timelineScale. No key is the scale that suits the range the rows span.
//
// The server refuses any other name (timelineScales in server/viewscale.go);
// check-timelinescale.mjs holds the two lists together.

export const TIMELINE_SCALES = ['day', 'week', 'month'] as const;

export type TimelineScale = (typeof TIMELINE_SCALES)[number];
