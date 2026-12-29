import { useState } from 'react';
import { BookA, BookOpenText, Languages, Mars, Venus } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { ReferenceProgress, ReferenceToolbar, type ReaderControls } from './ReferenceControls';
import type { FamilyMember, FamilyTree, Household } from './familyTreeModel';
import art from './family-amsterdam.svg';
import mobileArt from './family-amsterdam-mobile.svg';
import './readingFamilyTree.css';

type Panel = FamilyMember | 'guide';
type CardControls = { translated: boolean; onSelect: (person: FamilyMember) => void };

function SymbolBadge({ person }: { person: FamilyMember }) {
  const Icon = person.gender === 'female' ? Venus : Mars;
  return <span className="ft-symbol" data-branch={person.branch}>
    <Icon size={19} strokeWidth={1.8} aria-hidden />
    <span className="sr-only" lang="en">{person.gender}</span>
  </span>;
}

function Translate({ active, toggle }: { active: boolean; toggle: () => void }) {
  return <button type="button" lang="vi" className="ft-translate" onClick={toggle} aria-pressed={active}>
    <Languages size={18} aria-hidden />{active ? 'Ẩn bản dịch' : 'Xem bản dịch'}
  </button>;
}

function Person({ person, translated, onSelect }: CardControls & { person: FamilyMember }) {
  return <button type="button" className="ft-person" data-person={person.name} lang="en"
    data-branch={person.branch} aria-haspopup="dialog" onClick={() => onSelect(person)}>
    <SymbolBadge person={person} />
    <strong>{person.name}</strong>
    <span>{person.role}</span>
    {translated && <span lang="vi">{person.roleVi}</span>}
  </button>;
}

function Marriage() {
  return <span className="ft-marriage">
    <abbr lang="en" title="married to" aria-label="married to">m.</abbr>
  </span>;
}

function Couple({ family, ...controls }: CardControls & { family: Household }) {
  return <div className="ft-couple">
    <Person person={family.parents[0]} {...controls} />
    <Marriage />
    <Person person={family.parents[1]} {...controls} />
  </div>;
}

function Children({ family, ...controls }: CardControls & { family: Household }) {
  return <div className="ft-children">
    {family.children.map(person => <div key={person.name} className="ft-child">
      <Person person={person} {...controls} />
    </div>)}
  </div>;
}

// All generations use the same columns. Links end at the middle of the first and last child.
function FullTree({ tree, ...controls }: CardControls & { tree: FamilyTree }) {
  const { adults, sides, immediate } = tree;
  const households = [...new Set([immediate, ...sides.map(side => side.featured)])];
  const columns = (members: FamilyMember[]) => {
    const slots = members.map(person => adults.indexOf(person));
    return (Math.min(...slots) + 1) + ' / ' + (Math.max(...slots) + 2);
  };
  const { translated } = controls;
  const [father, mother] = immediate.parents;
  return <div className="ft-full">
    <div className="ft-legend">
      {sides.map(({surname}, index) => <span key={surname}>
        {translated ? (index ? 'Bên ngoại' : 'Bên nội') : (index ? 'Mother’s side' : 'Father’s side')} · {surname}
      </span>)}
      <p>{translated ? 'Chọn một người để xem họ có quan hệ gì với ' + tree.firstName + '.'
        : 'Select a person to see how they are related to ' + tree.firstName + '.'}</p>
    </div>
    <div className="ft-grid" style={{ gridTemplateColumns: 'repeat(' + adults.length + ', minmax(0, 1fr))' }}>
      {sides.map(({ grandparents, surname }) =>
        <div className="ft-grandparents" key={surname} style={{ gridColumn: columns(grandparents.children) }}>
          <Couple family={grandparents} {...controls} />
        </div>)}
      {adults.map((person, index) => {
        const group = sides.find(side => side.grandparents.children.includes(person));
        const siblings = group?.grandparents.children;
        const married = households.some(family => family.parents[0] === person);
        return <div key={person.name} className={siblings ? 'ft-adult ft-child' : 'ft-adult'}
          data-first={siblings && !siblings.includes(adults[index - 1])}
          data-last={siblings && !siblings.includes(adults[index + 1])}
          style={{ gridRow: 2, gridColumn: index + 1 }}>
          <Person person={person} {...controls} />
          {married && <Marriage />}
        </div>;
      })}
      {households.map(family =>
        <div key={family.parents[0].name} style={{ gridColumn: columns(family.parents), gridRow: 3 }}>
          <Children family={family} {...controls} />
        </div>)}
    </div>
    <div className="ft-notes">
      <div><strong lang="en">m. = married to</strong>
        <p>{translated ? father.name + ' và ' + mother.name + ' là vợ chồng.'
          : father.name + ' m. ' + mother.name + ' means ' + father.name + ' married ' + mother.name + '.'}</p>
      </div>
      <div><strong>{tree.nicknames}</strong><p>{translated ? tree.noteVi : tree.note}</p></div>
    </div>
  </div>;
}

function CompactTree({ tree, ...controls }: CardControls & { tree: FamilyTree }) {
  const [tab, setTab] = useState(0);
  const side = tree.sides[tab - 1];
  const family = side?.featured ?? tree.immediate;
  const { translated } = controls;
  const labels = translated ? ['Gia đình ' + tree.firstName, 'Bên nội', 'Bên ngoại']
    : [tree.firstName + '’s family', 'Dad’s side', 'Mum’s side'];
  return <div className="ft-compact">
    <nav aria-label={translated ? 'Nhánh gia đình' : 'Family branches'}>
      {labels.map((name, i) => <button type="button" key={i} aria-pressed={tab === i}
        onClick={() => setTab(i)}>{name}</button>)}
    </nav>
    <div key={tab} className="ft-branch" tabIndex={0} role="region" aria-label={labels[tab]}>
      <div>
        {side && <>
          <h2>{translated ? (tab === 1 ? 'Ông bà nội' : 'Ông bà ngoại') : tree.firstName + '’s grandparents'} · {side.surname}</h2>
          <Couple family={side.grandparents} {...controls} />
          <div className="ft-siblings" data-side={tab}>
            <h3>{translated ? 'Con của ' : ''}{side.grandparents.parents[0].name}
              {translated ? ' và ' : ' and '}{side.grandparents.parents[1].name}{translated ? '' : '’s children'}</h3>
            {side.grandparents.children.map(person => <Person key={person.name} person={person} {...controls} />)}
          </div>
        </>}
        <h2>{side ? (translated ? side.headingVi : side.heading) :
          (translated ? tree.immediateHeadingVi : tree.immediateHeading)}</h2>
        <Couple family={family} {...controls} />
        <Children family={family} {...controls} />
        {!side && <>
          <div className="ft-example">
            <p lang="en">{tree.example}</p>
            {translated && <p lang="vi">{tree.exampleVi}</p>}
          </div>
          <p className="ft-tip"><BookOpenText size={18} aria-hidden />
            {translated ? 'Chọn một người để xem quan hệ với ' + tree.firstName + '.' : 'Tap a name to learn more about the person.'}</p>
        </>}
      </div>
    </div>
  </div>;
}

function FamilyDialog({ panel, tree, translated, onClose }: {
  panel: Panel; tree: FamilyTree; translated: boolean; onClose: () => void;
}) {
  const [show, setShow] = useState(translated);
  const person = panel === 'guide' ? null : panel;
  const guide = [
    ['m. = married to', '“m.” between two names means the two people are married.', 'Hai tên nối bằng “m.” là một cặp vợ chồng.'],
    ['Parents and children', 'Follow the lines down from parents to their children. Children of the same parents are siblings.',
      'Đi theo đường nối từ bố mẹ xuống các con. Những người có cùng bố mẹ là anh chị em.'],
    [tree.nicknames, tree.note, tree.noteVi],
  ];
  const title = <span className="ft-dialog-title" lang="en">
    {person ? <SymbolBadge person={person} /> : <BookOpenText size={22} aria-hidden />}
    <span>{person?.fullName ?? 'Reading guide'}
      {person && <small data-branch={person.branch}>{person.role}
        {show && <span lang="vi"> · {person.roleVi}</span>}</small>}
    </span>
  </span>;
  return <Modal open onClose={onClose} title={title} maxWidthClass="max-w-[348px]" bodyClassName="ft-dialog">
    {person ? <>
      <p className="ft-sentence" lang="en">{person.sentence}</p>
      {show && <p className="ft-meaning" lang="vi">{person.translation}</p>}
    </> : guide.map(([term, meaning, vi]) => <div key={term} lang="en">
      <strong>{term}</strong><p>{meaning}</p>
      {show && <p className="ft-meaning" lang="vi">{vi}</p>}
    </div>)}
    <Translate active={show} toggle={() => setShow(!show)} />
  </Modal>;
}

export function ReadingFamilyTree({ tree, ...controls }: ReaderControls & { tree: FamilyTree }) {
  const [translated, setTranslated] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(null);
  const people = new Set([...tree.adults, ...tree.immediate.children,
    ...tree.sides.flatMap(side => [...side.grandparents.parents, ...side.featured.children])]);
  const guide = () => setPanel('guide');
  return <div className="ft-reader" data-reading-reference="family-tree" data-testid="reading-family-tree"
    lang={translated ? 'vi' : 'en'}>
    <ReferenceToolbar {...controls} shortTitle={tree.subject} english={!translated}>
      <button type="button" className="ref-lookup" onClick={guide} aria-haspopup="dialog"
        aria-label={translated ? 'Chú giải' : 'Guide'}>
        <BookA size={20} aria-hidden /><span className="ref-wide">{translated ? 'Chú giải' : 'Guide'}</span>
      </button>
      <Translate active={translated} toggle={() => setTranslated(!translated)} />
    </ReferenceToolbar>
    <div className="ref-banner">
      <div>
        <strong>{translated ? 'Đọc tham khảo' : 'Reference'}</strong>
        <h1 tabIndex={-1}><span className="ft-large">{translated ? 'Gia phả của ' + tree.subject : tree.subject + '’s family tree'}</span>
          <span className="ft-small">{translated ? 'Gia phả của ' + tree.firstName : 'Family tree'}</span></h1>
        <p>{translated ? '3 thế hệ' : '3 generations'}　·　{people.size}{translated ? ' thành viên' : ' people'}</p>
      </div>
      <picture>
        <source media="(max-width: 799px)" srcSet={mobileArt} />
        <img src={art} alt="" />
      </picture>
    </div>
    <FullTree tree={tree} translated={translated} onSelect={setPanel} />
    <CompactTree tree={tree} translated={translated} onSelect={setPanel} />
    <footer>
      <button type="button" onClick={guide} aria-haspopup="dialog">
        <BookOpenText size={19} aria-hidden />
        <span className="ft-large">{translated ? 'Cách đọc sơ đồ' : 'How to read the tree'}</span>
        <span className="ft-small">{translated ? 'Cách đọc' : 'Reading guide'}</span>
      </button>
      <ReferenceProgress {...controls} english={!translated} />
    </footer>
    {panel && <FamilyDialog panel={panel} tree={tree} translated={translated} onClose={() => setPanel(null)} />}
  </div>;
}
