import { run, all } from './db.js';
import { loadContent } from './content.js';

/**
 * Mirrors the content files into the database.
 *
 * Attempts and progress reference tasks by id (a foreign key), so a module added
 * to content/ must exist in the database before anyone can solve it. Running this
 * on every boot means authoring a new module never requires re-seeding or losing
 * student data.
 */
export function syncContentToDb(content = loadContent({ force: true })) {
  const knownModules = new Set(all('SELECT id FROM modules').map((row) => row.id));
  const knownTasks = new Set(all('SELECT id FROM tasks').map((row) => row.id));

  let addedModules = 0;
  let addedTasks = 0;

  for (const module of content.modules) {
    const payload = [
      module.order,
      module.block,
      module.title,
      module.goal,
      module.gradeTarget,
      module.weekLabel,
      module.contentReady,
    ];

    if (knownModules.has(module.id)) {
      run(
        `UPDATE modules SET ord = ?, block = ?, title = ?, goal = ?, grade_target = ?,
                week_label = ?, content_ready = ? WHERE id = ?`,
        [...payload, module.id],
      );
    } else {
      run(
        `INSERT INTO modules(id, ord, block, title, goal, grade_target, week_label, content_ready)
         VALUES(?,?,?,?,?,?,?,?)`,
        [module.id, ...payload],
      );
      addedModules += 1;
    }

    for (const [index, task] of module.tasks.entries()) {
      const taskPayload = [module.id, index, task.kind, task.weight, task.title];
      if (knownTasks.has(task.id)) {
        run('UPDATE tasks SET module_id = ?, ord = ?, kind = ?, weight = ?, title = ? WHERE id = ?',
          [...taskPayload, task.id]);
      } else {
        run('INSERT INTO tasks(id, module_id, ord, kind, weight, title) VALUES(?,?,?,?,?,?)',
          [task.id, ...taskPayload]);
        addedTasks += 1;
      }
    }
  }

  return { addedModules, addedTasks, modules: content.modules.length };
}
