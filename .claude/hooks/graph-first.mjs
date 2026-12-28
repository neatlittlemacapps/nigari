#!/usr/bin/env -S node --no-warnings
// A code file is not changed before the code graph was asked about it.
//
//   (as a hook)                                    # .claude/settings.json, one event on stdin
//   node .claude/hooks/graph-first.mjs --self-test # the story at the bottom, in a throwaway repository
//
// The rule was an instruction (AGENTS.md, .claude/rules/codegraph.md), and the
// one check, scripts/check-pr-codegraph.mjs, reads the pull request, which can
// be written from queries run after the work. In the busiest hour of spec 035's
// slice 8 a session asked the graph once and opened source files 66 times; it
// said so only when the owner asked (2026-12-28).
//
// What it does, per session:
//   - It remembers which files the graph was asked about: those an answer shows
//     (a source block, a caller, a blast radius), and those a query names.
//     `codegraph explore`, `callers`, `callees`, `impact`, `node` in the shell
//     count as the MCP tool does, by what the shell printed.
//   - Edit and Write on any other code file are refused, with the query to run.
//   - A shell command can change files in ways no pattern foretells (sed, a
//     Python script), so its changes are found afterwards, from git. The files
//     are owed a question: until it is asked, `git commit` is refused, and so is
//     finishing.
//   - A compacted conversation starts over: its answers are no longer there.
//
// What it lets through: a machine without a graph (it is each person's
// decision), files the index does not know, and a new file once the graph was
// asked anything. It shows that the graph was asked, not that the answer was
// used, and it does not guard against somebody out to deceive it.
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const CODE = /\.(go|tsx?|[mc]?js)$/;
const PATH = '[\\w@.+/-]+\\.(?:go|tsx?|[mc]?js)';
const ASKS = /(?:^|[\s;&|(])codegraph\s+(?:explore|callers|callees|impact|node)\s+([^|;&\n]*)/g;
// An option's value may be quoted, with spaces in it.
const WORD = `(?:"[^"]*"|'[^']*'|[^\\s"'])+`;
const COMMITS = new RegExp(`(?:^|[\\s;&|(])git(?:\\s+(?:-[cC]|--git-dir|--work-tree|--namespace)\\s+${WORD}|\\s+-${WORD})*\\s+commit\\b`);

/** The files a graph's answer is about, by the shapes only it prints. */
export function shownIn(answer) {
  // Up to its closing line this lists names it did not show; another answer
  // may follow.
  const text = answer.replace(/^\*\*Not shown above[\s\S]*?(?:^---$|(?![\s\S]))/gm, '');
  const found = new Set();
  for (const shape of [
    `\\*\\*\`(${PATH})\`\\*\\*`, // explore: a source block
    `\\((${PATH}):\\d+\\)`, // explore: the blast radius
    ` — (${PATH}):\\d+`, // callers, impact: a definition
    `^\\s+(${PATH}):\\d+$`, // callers: one of them
    `^(${PATH})\\n {2}\\w+ +\\S+:\\d+$`, // impact: a file and what is in it
  ])
    for (const m of text.matchAll(new RegExp(shape, 'gm'))) found.add(m[1]);
  return [...found];
}

/** The file names in a query: a path, or its last part. */
export const namedIn = (query) => [...query.matchAll(new RegExp(PATH, 'g'))].map((m) => m[0]);

const strings = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);

function session(root, id) {
  const git = (...args) => {
    try {
      return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 });
    } catch {
      return '';
    }
  };
  // Lines are only ever added: tools run side by side, and so do their hooks.
  const log = join(process.env.TMPDIR || tmpdir(), `nigari-graph-${String(id).replace(/[^\w-]/g, '')}.jsonl`);
  const add = (event) => appendFileSync(log, `${JSON.stringify(event)}\n`);
  const isAsked = (s, file) => s.asked.has(file) || [...s.named].some((n) => file === n || file.endsWith(`/${n}`)) || (s.any && s.made.has(file));
  const state = () => {
    // `owed`: file → what it held before, and whose command changed it (a
    // subagent's id, or '' for the session's own).
    const s = { asked: new Set(), any: false, named: new Set(), made: new Set(), owed: new Map(), last: null, tries: {} };
    if (!existsSync(log)) return s;
    for (const line of readFileSync(log, 'utf8').split('\n').filter(Boolean)) {
      const e = JSON.parse(line);
      if (e.reset) {
        s.asked.clear();
        s.named.clear();
        s.any = false;
      }
      for (const f of e.made ?? []) s.made.add(f);
      for (const [f, o] of Object.entries(e.owed ?? {})) if (!s.owed.has(f)) s.owed.set(f, o);
      if (e.asked) {
        s.any = true;
        for (const f of e.asked) s.asked.add(f);
        for (const n of e.named) s.named.add(n);
        // Settled for good: a compaction forgets the answer, not that.
        for (const f of s.owed.keys()) if (isAsked(s, f)) s.owed.delete(f);
      }
      if (e.last) s.last = e.last;
      if (e.tries) Object.assign(s.tries, e.tries);
    }
    return s;
  };

  let index;
  /** Whether the graph can answer for it. */
  const known = async (file) => {
    if (index === undefined) {
      try {
        const { DatabaseSync } = await import('node:sqlite');
        index = new DatabaseSync(join(root, '.codegraph/codegraph.db'), { readOnly: true }).prepare('SELECT 1 FROM files WHERE path = ?');
      } catch {
        index = null;
      }
    }
    return index ? !!index.get(file) : true;
  };

  const lines = (...args) => git(...args).split('\n').filter(Boolean);
  const blob = (commit, file) => git('rev-parse', '--verify', '--quiet', `${commit}:${file}`).trim();
  const hashes = (files) => {
    const here = files.filter((f) => existsSync(join(root, f)));
    const got = here.length ? lines('hash-object', '--no-filters', ...here.map((f) => join(root, f))) : [];
    return new Map(here.map((f, i) => [f, got[i]]));
  };
  /** The checkout: its commit, how often HEAD has moved, and the content of
   *  each code file that differs from the commit. */
  const checkout = () => ({
    head: git('rev-parse', '--verify', '--quiet', 'HEAD').trim(),
    moves: lines('log', '-g', '--format=%H', 'HEAD').length,
    dirty: Object.fromEntries(hashes([...new Set([...lines('diff', '--name-only', '--no-renames', '--diff-filter=d', 'HEAD'), ...lines('ls-files', '--others', '--exclude-standard')])].filter((f) => CODE.test(f)))),
  });
  /** What was changed here between two looks: file → what it held before ('' for
   *  a new one). Only files that differ from their commit, and those of commits
   *  made here, by HEAD's own log: a pull, a merge or another branch brings
   *  other people's. And only where the content is another than it was: a
   *  reworded commit or a soft reset changes none. */
  const changes = (was, is) => {
    const files = new Set(Object.keys(is.dirty));
    for (const line of lines('log', '-g', '--format=%H %gs', 'HEAD').slice(0, Math.max(0, is.moves - was.moves))) {
      const commit = line.match(/^(\w+) commit(?: \((?:amend|initial)\))?:/)?.[1];
      if (commit) for (const f of lines('diff-tree', '-r', '--root', '--no-commit-id', '--no-renames', '--diff-filter=d', '--name-only', commit)) if (CODE.test(f)) files.add(f);
    }
    // A merge that stopped halfway leaves the other side's files in the checkout.
    const theirs = ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REBASE_HEAD'].filter((h) => git('rev-parse', '--verify', '--quiet', h));
    const now = hashes([...files]);
    const found = new Map();
    for (const f of files) {
      const before = was.dirty[f] ?? blob(was.head, f);
      if (now.has(f) && now.get(f) !== before && !theirs.some((h) => blob(h, f) === now.get(f))) found.set(f, before);
    }
    return found;
  };

  return {
    log,
    known,
    reset: () => add({ reset: true }),
    ask: (query, answer) => add({ asked: shownIn(answer), named: namedIn(query).filter((n) => answer.includes(basename(n))) }),
    /** Looks at the files again; `by`: who owes a question for what changed
     *  since the last look, or null for nobody. Not since the command began: a
     *  command in the background writes between two others. So a person's own
     *  edit in the same checkout is asked about too, which costs one query. */
    async look(by) {
      const s = state();
      const last = checkout();
      const found = s.last ? changes(s.last, last) : new Map();
      const made = [...found].filter(([, before]) => !before).map(([f]) => f);
      for (const f of made) s.made.add(f);
      const owed = {};
      if (by !== null) for (const [f, was] of found) if (!isAsked(s, f) && (!was || (await known(f)))) owed[f] = { was, by };
      if (found.size || JSON.stringify(last) !== JSON.stringify(s.last)) add({ last, made, owed });
      return Object.keys(owed);
    },
    started: () => state().last !== null,
    /** What is still owed, by one or by all: not a change that was undone. */
    owed: (by) => {
      const mine = [...state().owed].filter(([, o]) => by === undefined || o.by === by);
      const now = hashes(mine.map(([f]) => f));
      return mine.filter(([f, o]) => now.has(f) && now.get(f) !== o.was).map(([f]) => f);
    },
    async mayEdit(file) {
      const s = state();
      if (isAsked(s, file)) return true;
      if (!existsSync(join(root, file))) return s.any;
      return !(await known(file));
    },
    tries: (by, n) => (n === undefined ? (state().tries[by] ?? 0) : add({ tries: { [by]: n } })),
  };
}

const query = (files) => `codegraph explore "${files.slice(0, 6).join(' ')}"`;
const HOW = 'The MCP tool codegraph_explore with the same words counts too. Read what it says about callers and blast radius before going on (.claude/rules/codegraph.md).';

/** One hook event: null when all is well, or what to tell the agent. */
export async function answer(event, root) {
  const { hook_event_name: name, tool_name: tool = '', tool_input: input = {} } = event;
  // At the start the graph may still be being built (codegraph.sh runs beside
  // this), and what was changed before the session is noted all the same.
  if (name !== 'SessionStart' && !existsSync(join(root, '.codegraph/codegraph.db'))) return null;
  const s = session(root, event.session_id ?? 'none');
  const by = event.agent_id ?? '';

  if (name === 'SessionStart') {
    if (event.source === 'compact') s.reset();
    await s.look(null);
    return null;
  }
  if (name === 'PreToolUse' && tool === 'Bash') {
    // A session older than this hook: from here on.
    if (!s.started()) await s.look(null);
    if (!COMMITS.test(input.command ?? '')) return null;
    await s.look(by);
    const owed = s.owed();
    return owed.length ? `Not committed: the code graph was not asked about ${owed.join(', ')}, changed in this session. Run first: ${query(owed)}. ${HOW}` : null;
  }
  if (name === 'PreToolUse') {
    const given = input.file_path;
    if (!given) return null;
    // A link in the way (macOS' /tmp) must not make it look like elsewhere.
    const whole = resolve(event.cwd ?? root, given);
    const real = existsSync(dirname(whole)) ? join(realpathSync(dirname(whole)), basename(whole)) : whole;
    const file = relative(realpathSync(root), real);
    if (file.startsWith('..') || isAbsolute(file) || !CODE.test(file)) return null;
    if (await s.mayEdit(file)) return null;
    return existsSync(real)
      ? `Not changed: the code graph was not asked about ${file} in this session. Run first: ${query([file])}. ${HOW}`
      : `Not made: the code graph was not asked anything in this session, and ${file} is new. Ask it about the area the file belongs to: codegraph explore "<symbols or question>". ${HOW}`;
  }
  if (name === 'PostToolUse' || name === 'PostToolUseFailure') {
    // A command that failed gives what it printed as its error.
    const said = strings([event.tool_response, event.error]).join('\n');
    if (tool.startsWith('mcp__codegraph__')) s.ask(strings(input).join(' '), said);
    if (tool === 'Bash') {
      const asked = [...(input.command ?? '').matchAll(ASKS)].map((m) => m[1]);
      if (asked.length && said.trim()) s.ask(asked.join(' '), said);
    }
    const owed = await s.look(by);
    return owed.length ? `Changed without asking the code graph: ${owed.join(', ')}. Ask now, and check the change against the answer: ${query(owed)}. Until then nothing can be committed and the work cannot be finished. ${HOW}` : null;
  }
  if (name === 'Stop' || name === 'SubagentStop') {
    await s.look(by);
    // A subagent answers for its own changes, the session for everybody's.
    const owed = s.owed(name === 'SubagentStop' ? by : undefined);
    if (!owed.length) return s.tries(by) ? (s.tries(by, 0), null) : null;
    const why = `The code graph was not asked about ${owed.join(', ')}, changed in this session. Run: ${query(owed)}. ${HOW}`;
    // As stop-gate.sh: three times, then the person is told instead.
    if (s.tries(by) >= 3) {
      s.tries(by, 0);
      return { person: why };
    }
    s.tries(by, s.tries(by) + 1);
    return why;
  }
  return null;
}

async function selfTest() {
  const { DatabaseSync } = await import('node:sqlite');
  const temp = realpathSync(mkdtempSync(join(tmpdir(), 'graph-first-')));
  process.env.TMPDIR = temp;
  const root = join(temp, 'repo');
  mkdirSync(join(root, '.codegraph'), { recursive: true });
  const git = (...args) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', ...args], { stdio: 'ignore' });
  const put = (file, text) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  };
  let count = 0;
  let failed = 0;
  const check = (what, got, want) => {
    count++;
    if (!!got === want) return;
    failed++;
    console.error(`self-test: ${what}: expected ${want ? 'to be stopped' : 'to pass'}, got ${JSON.stringify(got)}`);
  };
  let id = 's1';
  const send = (event) => answer({ session_id: id, cwd: root, ...event }, root);
  const edit = (file) => send({ hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: join(root, file) } });
  const shell = (command, stdout = '') => send({ hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command }, tool_response: { stdout, stderr: '' } });
  const commit = (command = 'git commit -m x') => send({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command } });
  const stop = () => send({ hook_event_name: 'Stop' });
  try {
    git('init', '-q');
    for (const f of ['a.go', 'web/b.tsx', 'web/c.ts', 'web/d.ts', 'web/e.mjs', 'odd.js']) put(f, '1\n');
    put('notes.md', '1\n');
    git('add', '.', ':!.codegraph');
    git('commit', '-qm', 'one');
    put('.git/info/exclude', '.codegraph/\n');
    check('no graph on this machine', await edit('a.go'), false);
    const db = new DatabaseSync(join(root, '.codegraph/codegraph.db'));
    db.exec('CREATE TABLE files (path TEXT PRIMARY KEY)');
    for (const f of ['a.go', 'web/b.tsx', 'web/c.ts', 'web/d.ts', 'web/e.mjs']) db.prepare('INSERT INTO files VALUES (?)').run(f);
    db.close();

    await send({ hook_event_name: 'SessionStart', source: 'startup' });
    check('an edit before asking', await edit('a.go'), true);
    check('a new file before asking anything', await edit('web/new.ts'), true);
    check('text is no code', await edit('notes.md'), false);
    check('a file the graph does not know', await edit('odd.js'), false);
    check('a file outside the repository', await edit('../x.go'), false);
    check('a grep that prints the file is no question', await shell('grep -n x a.go', 'a.go:1:x'), false);
    check('so the edit still waits', await edit('a.go'), true);

    await send({ hook_event_name: 'PostToolUse', tool_name: 'mcp__codegraph__codegraph_explore', tool_input: { query: 'how does a work' }, tool_response: [{ type: 'text', text: '**`a.go`** — a(function)\n\n**Not shown above**\n- (web/c.ts:3)' }] });
    check('an answer that shows the file', await edit('a.go'), false);
    check('a new file once asked', await edit('web/new.ts'), false);
    check('a name listed as not shown', await edit('web/c.ts'), true);
    await shell('codegraph callers b | head', 'Callers of "b" (1):\n\nfunction b (tsx) — web/b.tsx:4\nfunction    D\n  web/d.ts:7\n');
    check('a definition in callers', await edit('web/b.tsx'), false);
    check('a caller', await edit('web/d.ts'), false);
    await shell('codegraph explore "web/c.ts" >/dev/null');
    check('an answer thrown away', await edit('web/c.ts'), true);

    put('web/c.ts', '2\n');
    check('a shell edit nobody asked about', await shell("sed -i 's/1/2/' web/c.ts"), true);
    check('is said once', await shell('ls'), false);
    check('cannot be committed', await commit(), true);
    check('nor with options before it', await commit('cd x && git -c user.name=t commit -q'), true);
    check('git log is free', await commit('git log --grep commit'), false);
    check('nor finished', await stop(), true);
    await shell('codegraph explore "c.ts"', '**`web/c.ts`** — c(function)');
    check('asked: committed', await commit(), false);
    check('asked: finished', await stop(), false);
    git('commit', '-qam', 'two');
    check('a commit of what was seen', await shell('git commit -qam two'), false);

    put('web/e.mjs', '2\n');
    git('commit', '-qam', 'three');
    check('changed and committed in one command', await shell('sed -i … && git commit -qam three'), true);
    check('named in the query', await shell('codegraph impact web/e.mjs', 'no symbol web/e.mjs'), false);
    check('settles it', await stop(), false);

    put('web/made.ts', '1\n');
    check('a new file by the shell', await shell('cat > web/made.ts'), false);
    git('add', '.');
    git('commit', '-qm', 'four');
    await shell('git commit');
    check('what was made here needs no question later', await edit('web/made.ts'), false);

    git('checkout', '-q', '-b', 'other', 'HEAD~3');
    check('another branch is no edit', await shell('git checkout other'), false);

    await send({ hook_event_name: 'SessionStart', source: 'compact' });
    check('after compaction it is asked again', await edit('a.go'), true);

    id = 's3';
    await commit('ls');
    put('web/b.tsx', '3\n');
    check('a session older than the hook, from its first command on', await shell('sed'), true);
    git('checkout', 'web/b.tsx');

    // What the review of the first version found (#1561).
    id = 's4';
    const ask = (file) => shell(`codegraph explore "${file}"`, `**\`${file}\`** — x(function)`);
    await send({ hook_event_name: 'SessionStart', source: 'startup' });
    put('a.go', '5\n');
    check('a shell edit', await shell('sed'), true);
    git('checkout', 'a.go');
    check('undone, it is no longer owed', await commit(), false);
    put('a.go', '5\n');
    await shell('sed');
    await ask('a.go');
    git('commit', '-qam', 'five');
    await shell('git commit');
    await send({ hook_event_name: 'SessionStart', source: 'compact' });
    check('settled before a compaction, settled after it', await commit(), false);
    git('commit', '-q', '--amend', '-m', 'reworded');
    check('a reworded commit', await shell('git commit --amend'), false);
    git('reset', '-q', '--soft', 'HEAD~1');
    check('a soft reset', await shell('git reset --soft HEAD~1'), false);
    git('commit', '-qm', 'five again');
    await shell('git commit');
    git('checkout', '-q', '-b', 'theirs', 'HEAD~1');
    put('a.go', '6\n');
    put('web/c.ts', '6\n');
    put('web/theirs.ts', '6\n');
    git('add', '.');
    git('commit', '-qm', 'theirs');
    git('checkout', '-q', '-');
    id = 's5';
    await send({ hook_event_name: 'SessionStart', source: 'startup' });
    try {
      git('merge', 'theirs');
    } catch {
      /* the conflict in a.go */
    }
    const conflict = await shell('git merge theirs');
    check('a merge that stops: the file in conflict', conflict?.includes('a.go'), true);
    check('and none that came with it', /c\.ts|theirs\.ts/.test(conflict), false);
    git('merge', '--abort');
    check('given up, nothing is owed', await commit(), false);
    const two = '**`a.go`** — x\n\n**Not shown above — explore**\n- (web/d.ts:3)\n\n---\n> note\n**`web/b.tsx`** — y\n';
    check('two answers in one', shownIn(two).join() === 'a.go,web/b.tsx', true);
    put('web/c.ts', '8\n');
    await shell('sed');
    check('an option in quotes', await commit('git -c user.name="Claude Code" commit -m x'), true);
    check('and a folder in quotes', await commit("git -C '/a b' commit"), true);
    check('a subagent does not answer for it', await send({ hook_event_name: 'SubagentStop', agent_id: 'helper' }), false);
    check('the session does', await stop(), true);
    await send({ hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', tool_input: { command: 'codegraph explore "web/c.ts"; false' }, error: 'Exit code 1\n**`web/c.ts`** — c' });
    check('asked in a command that failed', await stop(), false);
    git('checkout', '.');

    // Changes found at the start are somebody else's.
    id = 's2';
    put('web/d.ts', 'before\n');
    await send({ hook_event_name: 'SessionStart', source: 'startup' });
    check('a change from before the session', await shell('ls'), false);
    put('web/d.ts', 'after\n');
    check('and one on top of it', await shell('sed'), true);
    for (let i = 0; i < 3; i++) check('three times', typeof (await stop()) === 'string', true);
    check('then the person hears it', (await stop()).person, true);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
  if (failed) process.exit(1);
  console.log(`graph-first self-test: ${count} cases pass`);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--self-test')) await selfTest();
  else {
    const event = JSON.parse(readFileSync(0, 'utf8'));
    const root = process.env.CLAUDE_PROJECT_DIR ?? resolve(dirname(fileURLToPath(import.meta.url)), '../..');
    const why = await answer(event, root);
    if (why?.person) console.log(JSON.stringify({ systemMessage: why.person }));
    else if (why) {
      // Exit 2 hands the reason to the agent: before a tool it also refuses it.
      process.stderr.write(`${why}\n`);
      process.exitCode = 2;
    }
  }
}
