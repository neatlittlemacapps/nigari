// A row's page changing its database's properties (spec 015, research R5, R7).
// The rules are in propertyRules.ts, which the new frontend shares; this file
// adds web/'s words for a new status's options.

import { addPropertyNamed } from './propertyRules';
import { statusNames } from './statusGroups';
import type { PropDef, PropType } from './types';

export { isUnset } from './isUnset';
export { applyPropertyChange, duplicateProperty, emptyAtOpen, freeId, optionId, slug, visibleOnRowPage } from './propertyRules';

/** A new property at the end, as the dialog's Add makes it. */
export const addProperty = (schema: readonly PropDef[], type: PropType, name: string): PropDef[] => addPropertyNamed(schema, type, name, statusNames);
