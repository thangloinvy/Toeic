import { useEffect, useState } from 'react';
import { fetchParaphraseMappings } from '../../services/paraphraseService';
import type { ParaphraseMapping } from '../../utils/paraphraseAlignmentEngine';
import ParaphraseMatrixLibrary from './ParaphraseMatrixLibrary';
import { QuickParaphraseExtractorDrawer } from './QuickParaphraseExtractorDrawer';

export default function TeacherParaphraseWorkspace() {
  const [version, setVersion] = useState(0);
  const [edit, setEdit] = useState<ParaphraseMapping | 'new' | null>(null);
  const [groups, setGroups] = useState<string[]>([]);
  useEffect(() => {
    let current = true;
    void fetchParaphraseMappings().then(rows => {
      if (current) setGroups([...new Set(rows.flatMap(row => row.concept_group ?? []))].sort((a,b) => a.localeCompare(b, 'vi')));
    }).catch(() => {});
    return () => { current = false; };
  }, [version]);
  return <>
    <ParaphraseMatrixLibrary teacherMode version={version} onCreate={() => setEdit('new')} onEdit={setEdit} />
    {edit && <QuickParaphraseExtractorDrawer editing={edit === 'new' ? undefined : edit}
      conceptGroups={groups} onClose={() => setEdit(null)} onSaved={() => setVersion(x => x + 1)} />}
  </>;
}
