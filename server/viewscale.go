package server

import (
	"fmt"
	"reflect"
	"strings"
)

// A timeline's scale (spec 036, research R4): timelineScale on the view, how
// wide a day is drawn. No key means the scale that suits the range the rows
// span, so a view saved before this keeps none. It is how the view looks, not
// what it shows, so the activity log leaves it out like a column's width.
//
// One rule on every door that saves views: normalizeViews for REST and
// applyViewSpec for set_view, on a database or an embed.
// web/scripts/check-timelinescale.mjs holds the names to web/src/timelineScale.ts.

var timelineScales = []string{"day", "week", "month"}

// errViewScale marks a refusal of checkTimelineScale, so REST can answer it
// with its own code (invalid_view_scale).
type errViewScale struct{ msg string }

func (e errViewScale) Error() string { return e.msg }

// checkTimelineScale validates view["timelineScale"] in place. was is the
// view's scale before this save. An unchanged one is left alone: a timeline
// that became a table keeps its scale, unused, for when it is a timeline again.
func checkTimelineScale(view map[string]any, was any, named bool) error {
	v, has := view["timelineScale"]
	if !has {
		return nil
	}
	if v == nil || v == "" {
		delete(view, "timelineScale")
		return nil
	}
	if !named && reflect.DeepEqual(v, was) {
		return nil
	}
	if t, _ := view["type"].(string); t != "timeline" {
		return errViewScale{fmt.Sprintf("only a timeline has a scale; this view is a %s", t)}
	}
	for _, s := range timelineScales {
		if v == s {
			return nil
		}
	}
	return errViewScale{fmt.Sprintf("%v is not a scale of a timeline: use %s", v, strings.Join(timelineScales, ", "))}
}
