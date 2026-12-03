"""Design experiment only. Builds synthetic files in a temporary directory."""
from contextlib import closing
import hashlib
import io
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import zipfile


LEGACY = '020e8ea755ec9f6256aebe13c61c5ecac6099825'
MAIN = '83074922a6a752218fe128353050f3d237b9a175'
HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
FILES = {int(path.name[:2]): path for path in HERE.glob('[0-9][0-9]-*.sql')}
NOW = '2026-11-29T00:00:00+00:00'
REFS = '["e1"]'
HASH = 'a' * 64
SQL_EDGE_CHECK = """
SELECT e.id FROM task_edges e
LEFT JOIN tasks b ON b.id=e.before_task_id AND b.owner_id=e.owner_id AND b.case_id IS e.case_id
LEFT JOIN tasks a ON a.id=e.after_task_id AND a.owner_id=e.owner_id AND a.case_id IS e.case_id
WHERE b.id IS NULL OR a.id IS NULL OR b.id=a.id
"""


def db_open(path):
    db = sqlite3.connect(path)
    db.execute('PRAGMA foreign_keys=ON')
    db.execute('PRAGMA journal_mode=WAL')
    return db


def sql_statements(path):
    pending = ''
    for line in path.read_text(encoding='utf-8').splitlines(keepends=True):
        pending += line
        if sqlite3.complete_statement(pending):
            yield pending
            pending = ''
    assert not pending.strip()


def upgrade(db, number, fault=False):
    assert not db.in_transaction and db.execute('PRAGMA foreign_keys').fetchone() == (1,)
    if number == 22:
        db.execute('PRAGMA foreign_keys=OFF')
        assert db.execute('PRAGMA foreign_keys').fetchone() == (0,)
    try:
        db.execute('BEGIN IMMEDIATE')
        applied = {row[0] for row in db.execute('SELECT version FROM schema_migrations')}
        if number in applied:
            db.rollback()
            return
        assert set(range(1, 21)) <= applied
        prerequisites = {21: set(), 22: set(), 23: set(), 24: {21,22}, 25: set(), 26: set(), 27: {22}}
        assert prerequisites[number] <= applied
        if number == 22:
            assert db.execute(SQL_EDGE_CHECK).fetchone() is None
        for sql in sql_statements(FILES[number]):
            db.execute(sql)
        assert db.execute('PRAGMA foreign_key_check').fetchall() == []
        assert db.execute('PRAGMA integrity_check').fetchall() == [('ok',)]
        db.execute('INSERT INTO schema_migrations(version,name,checksum,applied_at) VALUES(?,?,?,?)',
                   (number, FILES[number].stem, hashlib.sha256(FILES[number].read_bytes()).hexdigest(), NOW))
        if fault:
            raise RuntimeError('injected immediately before commit')
        db.commit()
    except BaseException:
        db.rollback()
        raise
    finally:
        db.execute('PRAGMA foreign_keys=ON')
        assert db.execute('PRAGMA foreign_keys').fetchone() == (1,)


def add(db, table, *values):
    db.execute(f'INSERT INTO {table} VALUES({",".join("?" for _ in values)})', values)


def files_sha(root):
    return {str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest()
            for folder in ('document_uploads', 'vault_uploads') for p in (root / folder).rglob('*') if p.is_file()}


def seed(db, root):
    original = b'synthetic document'
    for folder, key, data in [('document_uploads','d1',original), ('vault_uploads','v1',b'synthetic vault')]:
        target = root / folder / 'a' / key
        target.parent.mkdir(parents=True)
        target.write_bytes(data)
    for user in ('a','b'):
        add(db,'users',user,user+'@example.invalid','synthetic',NOW,NOW,None)
    for case, owner in [('c1','a'),('c2','a'),('cb','b')]:
        add(db,'cases',case,owner,case,'other','review','UNKNOWN',None,NOW,NOW,None,'[]')
    for task, state in [('t1','done'),('t2','todo')]:
        add(db,'tasks',task,'a','c1',task,state,None,REFS,NOW,NOW,30)
    for evidence, case, phrase in [('e1','c1','line one'),('e2','c1','line two'),('e3','c2','line one')]:
        add(db,'evidence',evidence,'a',case,'synthetic',phrase,'line',None,NOW)
    add(db,'task_edges','edge','a','c1','t1','t2')
    add(db,'task_edge_evidence','edge','a',REFS,'document')
    add(db,'task_planning','t1','a',0,30,30,1,1,'e1',NOW)
    add(db,'materials','m1','a','c1','material','missing',REFS,NOW)
    add(db,'task_material_links','a','t1','m1')
    add(db,'schedule_items','s1','a','c1','t1','schedule','task',NOW,'2026-11-29T01:00:00+00:00',NOW,NOW)
    add(db,'case_reviews','a','c1',1,'confirmed','{}','{}',NOW)
    add(db,'import_batches','b1','a','notice','completed',1,1,NOW,NOW,NOW,'completed','c1','{}',NOW,NOW)
    add(db,'import_sources','s-file','a','b1','file','notice.txt','completed',None,'{}',None,'e1',NOW,NOW)
    add(db,'documents','d1','a','notice.txt','text/plain',hashlib.sha256(original).hexdigest(),len(original),'parsed',None,NOW,1)
    add(db,'source_documents','a','s-file','d1')
    for line, ordinal, value in [('l1',1,'line one'),('l2',2,'line two')]:
        add(db,'document_lines',line,'a','d1',ordinal,None,value,line,None,None,None,None,None)
    for evidence,line in [('e1','l1'),('e2','l2'),('e3','l1')]:
        add(db,'evidence_lines','a',evidence,'d1',line)
    add(db,'case_attachment_documents','a','c1','d1','e1')
    add(db,'vault_items','v1','a','vault','other','text/plain',len(b'synthetic vault'),'local','v1',NOW,NOW)
    add(db,'vault_case_links','a','v1','c1')
    for task in ('t1','t2'):
        add(db,'vault_task_links','a','v1',task)
    db.commit()


def projection(db):
    return {table: tuple(column[1] for column in db.execute(f'PRAGMA table_info("{table}")'))
            for (table,) in db.execute("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'")}


def rows(db, columns, version=20):
    return {table: sorted(db.execute(f'SELECT {",".join(names)} FROM "{table}"'
                    + (f' WHERE version<={version}' if table == 'schema_migrations' else '')).fetchall(), key=repr)
            for table, names in columns.items()}


def reject(db, fn):
    db.execute('SAVEPOINT rejected')
    try:
        fn()
    except sqlite3.IntegrityError:
        pass
    else:
        raise AssertionError('invalid relation accepted')
    finally:
        db.execute('ROLLBACK TO rejected')
        db.execute('RELEASE rejected')


def new_tasks(db):
    for task, owner in [('x','a'),('y','a'),('z','b')]:
        add(db,'tasks',task,owner,None,task,'todo',None,'[]',NOW,NOW,None,'user_input',1)
    add(db,'evidence','ex','a',None,'user','new scope',None,None,NOW,'x','user_input')
    add(db,'task_edges','ix','a',None,'x','y')
    reject(db, lambda: add(db,'evidence','bad','a','c1','user','bad',None,None,NOW,'x','user_input'))
    reject(db, lambda: add(db,'evidence','bad','a',None,'user','bad',None,None,NOW,None,'user_input'))
    reject(db, lambda: add(db,'evidence','bad','b',None,'user','bad',None,None,NOW,'x','user_input'))
    reject(db, lambda: add(db,'evidence','bad','a',None,'user','bad',None,None,NOW,'t1','user_input'))
    reject(db, lambda: add(db,'task_edges','bad','a',None,'x','z'))
    reject(db, lambda: add(db,'task_edges','bad','a',None,'x','t1'))
    reject(db, lambda: add(db,'task_edges','bad','a',None,'x','y'))
    assert db.execute("SELECT text FROM evidence WHERE owner_id='a' AND task_id='y' AND id='ex'").fetchone() is None
    db.commit()


def verify_failed_task_write(db):
    try:
        db.execute('BEGIN IMMEDIATE')
        add(db,'tasks','rolled-back','a',None,'task','todo',None,'[]',NOW,NOW,None,'user_input',1)
        add(db,'evidence','ok-before-fault','a',None,'user','draft',None,None,NOW,'rolled-back','user_input')
        add(db,'evidence','invalid','b',None,'user','draft',None,None,NOW,'rolled-back','user_input')
    except sqlite3.IntegrityError:
        db.rollback()
    else:
        db.rollback()
        raise AssertionError('invalid task write was accepted')
    assert db.execute("SELECT 1 FROM tasks WHERE id='rolled-back'").fetchone() is None
    assert db.execute("SELECT 1 FROM evidence WHERE id='ok-before-fault'").fetchone() is None


def initialize(checkout, path):
    env = dict(os.environ, DATABASE_PATH=str(path), DEMO_MODE='false',
               REFRESH_TOKEN_PEPPER='synthetic-rehearsal', LLM_BASE_URL='', LLM_MODEL='', LLM_API_KEY='')
    env['PYTHONPATH'] = str(checkout / 'server')
    subprocess.run([sys.executable, '-B', '-c', 'from app.bootstrap import database; database()'],
                   cwd=checkout, env=env, check=True)


def archive(commit, checkout):
    data = subprocess.check_output(['git','archive','--format=zip',commit,'server/app','shared',
                                    'scripts/server-data-backup.py'],cwd=REPO)
    with zipfile.ZipFile(io.BytesIO(data)) as zipped:
        zipped.extractall(checkout)


def seed_schedule_and_knowledge(db):
    for draft, revision in [('parent',1),('child',2)]:
        add(db,'schedule_drafts',draft,'a',HASH,json.dumps({'revision':revision,'suggestions':[
            {'task_id':'t1','case_id':'c1','item_id':'s1'}]}),'pending',NOW,None)
    add(db,'schedule_draft_successors','parent','child')
    add(db,'schedule_item_completions','s1','a')
    add(db,'knowledge_documents','kn','a','d1','syn','other','syn',None,'indexed',NOW)
    add(db,'knowledge_chunks','ch','a','kn',0,'line one','["l1"]',None,'legacy-algorithm')
    db.commit()


def candidate(db):
    snapshot = {'sources':[{'source_id':'s-file','status':'completed'}], 'refs':{'r1':{
        'kind':'document_line','source_id':'s-file','document_id':'d1','line_id':'l1'}}}
    raw = json.dumps(snapshot,sort_keys=True,separators=(',',':'))
    digest = hashlib.sha256(raw.encode()).hexdigest()
    add(db,'notice_candidate_sets','set1','a','b1',1,1,raw,digest,NOW)
    reject(db, lambda: add(db,'notice_candidate_sets','bad','b','b1',1,1,raw,digest,NOW))
    for index in range(1,5):
        add(db,'notice_candidates',f'n{index}','a','set1',f'k{index}','{}',0,None)
    reject(db, lambda: db.execute("UPDATE notice_candidate_sets SET batch_revision=2"))
    reject(db, lambda: db.execute("UPDATE notice_candidates SET candidate_json='{}'"))
    db.execute("UPDATE notice_candidates SET decision_revision=1,decision_json='{}'")
    db.commit()


def confirm(db, name, key, action, case, revision=1):
    add(db,'notice_candidate_confirmations','a',key,'set1',name,revision,action,case,HASH,
        json.dumps({'action':action,'case_id':case}),NOW)
    if case is not None:
        add(db,'notice_candidate_case_links','a','set1',name,case)


def mappings(db):
    reject(db, lambda: confirm(db,'n1','op','link_case','c1',2))
    reject(db, lambda: confirm(db,'n1','op','link_case','cb'))
    confirm(db,'n1','op','link_case','c1')
    confirm(db,'n2','op2','link_case','c2')
    confirm(db,'n3','op3','ignore',None)
    reject(db, lambda: confirm(db,'n3','op4','ignore',None))
    reject(db, lambda: confirm(db,'n4','op3','ignore',None))
    reject(db, lambda: add(db,'notice_candidate_case_links','a','set1','n3','c1'))
    reject(db, lambda: add(db,'notice_candidate_evidence_links','a','set1','n1','c1','r1','ex'))
    reject(db, lambda: add(db,'notice_candidate_evidence_links','a','set1','n1','c1','r1','e2'))
    reject(db, lambda: add(db,'notice_candidate_evidence_links','a','set1','n2','c2','r1','e1'))
    reject(db, lambda: add(db,'notice_candidate_evidence_links','a','set1','n1','c1','bad','e1'))
    add(db,'notice_candidate_evidence_links','a','set1','n1','c1','r1','e1')
    add(db,'notice_candidate_evidence_links','a','set1','n2','c2','r1','e3')
    add(db,'case_attachment_documents','a','c2','d1','e3')
    db.execute("DELETE FROM case_attachment_documents WHERE owner_id='a' AND case_id='c2' AND document_id='d1'")
    assert db.execute('SELECT case_id FROM case_attachment_documents').fetchall() == [('c1',)]
    db.commit()
    # The simulated writer has already written both Case and receipt when the Evidence mapping fails.
    try:
        db.execute('BEGIN IMMEDIATE')
        db.execute("INSERT INTO cases(id,owner_id,title,category,status,created_at,updated_at) "
                   "VALUES('new','a','Synthetic','other','review',?,?)", (NOW,NOW))
        confirm(db,'n4','fault','create_case','new')
        add(db,'notice_candidate_evidence_links','a','set1','n4','new','r1','e1')
    except sqlite3.IntegrityError:
        db.rollback()
    else:
        db.rollback()
        raise AssertionError('cross-Case Evidence accepted')
    assert db.execute("SELECT 1 FROM cases WHERE id='new'").fetchone() is None
    assert db.execute("SELECT 1 FROM notice_candidate_confirmations WHERE operation_key='fault'").fetchone() is None
    assert db.execute("SELECT 1 FROM notice_candidate_case_links WHERE candidate_id='n4'").fetchone() is None


def extra_constraints(db):
    add(db,'ai_operations','a','ai','preview',HASH,'running','token-internal-test',None,NOW,NOW)
    add(db,'ai_attempts','a','ai',1,HASH,'synthetic','bucket',10,None,'unknown',NOW,NOW)
    reject(db, lambda: add(db,'ai_attempts','a','ai',2,HASH,'synthetic','bucket',10,None,'reserved',NOW,NOW))
    assert db.execute('SELECT count(*) FROM knowledge_index_metadata').fetchone() == (0,)
    add(db,'knowledge_index_metadata','a','kn',1,HASH,'test',NOW)
    add(db,'cm_course_scopes','a','course',0,1)
    add(db,'cm_course_scopes','b','course',0,1)
    reject(db, lambda: add(db,'cm_material_links','b','course','d1',1,HASH))
    add(db,'cm_material_links','a','course','d1',1,HASH)
    db.execute("DELETE FROM knowledge_chunks WHERE knowledge_id='kn'")
    db.execute("DELETE FROM knowledge_documents WHERE id='kn'")
    assert db.execute('SELECT count(*) FROM knowledge_index_metadata').fetchone() == (0,)
    assert db.execute('SELECT count(*) FROM cm_material_links').fetchone() == (1,)
    assert db.execute('SELECT count(*) FROM documents').fetchone() == (1,)
    db.commit()


def exercise(tmp):
    legacy_code, current_code = tmp/'legacy-code',tmp/'current-code'
    archive(LEGACY,legacy_code)
    archive(MAIN,current_code)

    def backup_cmd(*args):
        subprocess.run([sys.executable,'-B',str(current_code/'scripts/server-data-backup.py'),
                        *map(str,args)],check=True)

    for lane, entry_version, checkout in [('historical',18,legacy_code),('current',20,current_code)]:
        origin, restored = tmp/(lane+'-origin'),tmp/(lane+'-restored')
        initialize(checkout,origin/'ruleflow.db')
        with closing(db_open(origin/'ruleflow.db')) as db:
            assert db.execute('SELECT max(version) FROM schema_migrations').fetchone() == (entry_version,)
            seed(db,origin)
            if entry_version == 20:
                seed_schedule_and_knowledge(db)
            original_columns = projection(db)
            original_rows = rows(db,original_columns,entry_version)
        hashes = files_sha(origin)
        if lane == 'historical':
            saved = tmp/(lane+'-backup')
            backup_cmd('backup','--writers-stopped','--data-dir',origin,'--output',saved)
            backup_cmd('verify','--backup',saved)
            backup_cmd('restore','--backup',saved,'--output',restored)
            initialize(current_code,restored/'ruleflow.db')
        else:
            import shutil
            shutil.copytree(origin, restored)
        with closing(db_open(restored/'ruleflow.db')) as db:
            assert db.execute('SELECT max(version) FROM schema_migrations').fetchone() == (20,)
            assert original_rows == rows(db,original_columns,entry_version)
            if entry_version == 18:
                assert db.execute('SELECT count(*) FROM schedule_item_completions').fetchone() == (0,)
                assert db.execute('SELECT count(*) FROM schedule_draft_successors').fetchone() == (0,)
                seed_schedule_and_knowledge(db)
            baseline_columns = projection(db)
            baseline_rows = rows(db,baseline_columns)
            upgrade(db,21)
            candidate(db)
            assert baseline_rows == rows(db,baseline_columns)
            structure = db.execute('SELECT * FROM sqlite_schema ORDER BY name').fetchall()
            ledger = db.execute('SELECT * FROM schema_migrations ORDER BY version').fetchall()
            try:
                upgrade(db,22,fault=True)
            except RuntimeError as exc:
                assert str(exc) == 'injected immediately before commit'
            else:
                raise AssertionError('fault not injected')
            assert structure == db.execute('SELECT * FROM sqlite_schema ORDER BY name').fetchall()
            assert ledger == db.execute('SELECT * FROM schema_migrations ORDER BY version').fetchall()
            assert baseline_rows == rows(db,baseline_columns)
            # AI and CM-004 structural independence are verified using an alternative ordering on lane 2.
            order = (22,23,24,25,26,27) if lane == 'historical' else (23,26,22,27,25,24)
            for v in order:
                upgrade(db,v)
            assert baseline_rows == rows(db,baseline_columns)
            assert len(db.execute('SELECT * FROM schedule_draft_successors').fetchall()) == 1
            assert db.execute('SELECT * FROM schedule_item_completions').fetchall() == [('s1','a')]
            assert db.execute('SELECT DISTINCT origin,content_revision FROM tasks').fetchall() == [('legacy_unknown',1)]
            assert db.execute('SELECT DISTINCT task_id,source_kind FROM evidence').fetchall() == [(None,'legacy_unknown')]
            assert db.execute('SELECT count(*) FROM schema_migrations').fetchone() == (27,)
            assert db.execute('PRAGMA foreign_key_list(schedule_item_completions)').fetchone()[2] == 'schedule_items'
            before_repeat = db.execute('SELECT * FROM schema_migrations ORDER BY version').fetchall()
        initialize(current_code,restored/'ruleflow.db')
        with closing(db_open(restored/'ruleflow.db')) as db:
            for v in range(21,28):
                upgrade(db,v)
            assert before_repeat == db.execute('SELECT * FROM schema_migrations ORDER BY version').fetchall()
            assert baseline_rows == rows(db,baseline_columns)
            verify_failed_task_write(db)
            new_tasks(db)
            mappings(db)
            extra_constraints(db)
            assert db.execute('PRAGMA integrity_check').fetchall() == [('ok',)]
            assert db.execute('PRAGMA foreign_key_check').fetchall() == []
            assert hashes == files_sha(restored) == files_sha(origin)
            print(f'PASS {lane} v{entry_version} → v27; {len(original_columns)} original tables, '
                  f'{len(baseline_columns)} v20 columns projections, direct/logical links, file hashes, '
                  'repeat, injected rollback, Task/confirmation rollback, AI/CM/FK negatives')
        if lane == 'historical':
            backup_cmd('backup','--writers-stopped','--data-dir',restored,'--output',tmp/'upgraded-backup')
            backup_cmd('verify','--backup',tmp/'upgraded-backup')


if __name__ == '__main__':
    print('SQLite',sqlite3.sqlite_version)
    with tempfile.TemporaryDirectory(dir=REPO.parent,prefix='tmp-synthetic-') as work:
        exercise(Path(work).resolve())
