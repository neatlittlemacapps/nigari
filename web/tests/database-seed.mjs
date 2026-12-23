// A database with a property of every type and rows that use them, for the
// tests of the new frontend's table (spec 035). Not a test of its own.

export const OPTIONS = [
  { id: 'web', name: 'Website', color: '#337ea9' },
  { id: 'app', name: 'App', color: '#448361' },
  { id: 'print', name: 'Print', color: '#d44c47' },
];
export const STEPS = [
  { id: 'todo', name: 'Next', color: '#337ea9', group: 'todo' },
  { id: 'doing', name: 'Doing', color: '#cb912f', group: 'in_progress' },
  { id: 'done', name: 'Shipped', color: '#448361', group: 'complete' },
];

/** `api(method, path, body)` as the owner. Answers the database, its rows by
 *  title and the related database's. */
export async function seedDatabase(api, { workspaceId, person, views }) {
  const make = (title) => api('POST', '/api/pages', { title, type: 'collection', workspaceId });
  const goals = await make('Goals');
  const goal = {};
  for (const title of ['Grow', 'Hire', 'Rest']) goal[title] = await api('POST', '/api/pages', { parentId: goals.id, title });
  const tasks = await make('Tasks');
  const schema = [
    { id: 'check', name: 'Ready', type: 'checkbox' },
    { id: 'note', name: 'Note', type: 'text' },
    { id: 'hours', name: 'Hours', type: 'number' },
    { id: 'kind', name: 'Kind', type: 'select', options: OPTIONS },
    { id: 'tags', name: 'Tags', type: 'multiselect', options: OPTIONS },
    { id: 'step', name: 'Step', type: 'status', options: STEPS },
    { id: 'due', name: 'Due', type: 'date' },
    { id: 'link', name: 'Link', type: 'url' },
    { id: 'who', name: 'Who', type: 'person' },
    { id: 'goal', name: 'Goal', type: 'relation', relationCollection: goals.id },
    { id: 'list', name: 'Steps', type: 'checklist' },
    { id: 'files', name: 'Papers', type: 'files' },
    { id: 'twice', name: 'Twice', type: 'formula', formula: '{hours} * 2' },
    { id: 'seen', name: 'Activity', type: 'lastActivity' },
  ];
  await api('PUT', `/api/collections/${tasks.id}`, { schema, views });
  const rows = {};
  for (const [title, props] of [
    ['Launch', { check: true, note: 'By spring', hours: 8, kind: 'web', tags: ['web', 'app'], step: 'doing', due: '2020-03-14', link: 'https://example.com/a', who: person, goal: [goal.Grow.id], list: [{ id: 'a', text: 'Draft', done: true }, { id: 'b', text: 'Send', done: false }] }],
    ['Brochure', { hours: 2.5, kind: 'print', step: 'todo', due: '2031-01-02' }],
    ['Contact page', { hours: 3, kind: 'web', step: 'done', note: 'Short' }],
    ['Bare', {}],
  ]) rows[title] = await api('POST', '/api/pages', { parentId: tasks.id, title, props });
  return { goals, goal, tasks, rows, schema };
}

export const TABLE_VIEWS = [
  { id: 'all', name: 'All', type: 'table' },
  { id: 'web', name: 'Web only', type: 'table', filters: [{ property: 'kind', op: 'is', value: 'web' }] },
  { id: 'sorted', name: 'By hours', type: 'table', sort: { property: 'hours', dir: 'desc' }, hidden: ['files', 'seen'], colOrder: ['step', 'hours', 'kind'] },
  { id: 'board', name: 'Board', type: 'board', groupBy: 'step' },
];
