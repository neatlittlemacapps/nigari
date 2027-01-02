import type { MenuFunction } from '../editor/menuIcons';

// What a person can do to a template of the workspace, listed once (spec 037,
// T027; Content actions, as actions/page.ts does for a page). Making a page
// from it is none of these: that is what opening its row does.
//
// web/'s three, in its order. Each changes something, so a reader has none.

export type TemplateAction = {
  id: 'editTemplate' | 'removeTemplateFlag' | 'trash';
  fn: MenuFunction;
  group: 'change' | 'danger';
};

export const TEMPLATE_ACTIONS: readonly TemplateAction[] = [
  { id: 'editTemplate', fn: 'edit', group: 'change' },
  { id: 'removeTemplateFlag', fn: 'removeTemplateFlag', group: 'change' },
  { id: 'trash', fn: 'delete', group: 'danger' },
];
