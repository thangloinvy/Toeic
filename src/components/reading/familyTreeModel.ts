// The OCR on page 63 interleaves the two branches and drops all the connectors.
// Store reviewed relationships explicitly. Never infer a marriage from adjacent names.
export interface FamilyMember {
  name: string;
  fullName: string;
  gender: 'male' | 'female';
  branch: 'paternal' | 'maternal' | 'sibling' | 'focus';
  role: string;
  roleVi: string;
  sentence: string;
  translation: string;
}

export interface Household {
  parents: [FamilyMember, FamilyMember];
  children: FamilyMember[];
}

export interface FamilyTree {
  subject: string;
  firstName: string;
  immediateHeading: string;
  immediateHeadingVi: string;
  sides: {
    surname: string;
    grandparents: Household;
    featured: Household;
    heading: string;
    headingVi: string;
  }[];
  // Display order only. The same households supply all connections on both layouts.
  adults: FamilyMember[];
  immediate: Household;
  example: string;
  exampleVi: string;
  note: string;
  noteVi: string;
  nicknames: string;
}

const michael: FamilyMember = {
  name: 'Michael', fullName: 'Michael Frank', gender: 'male', branch: 'paternal',
  role: 'Grandfather', roleVi: 'Ông nội',
  sentence: 'Michael was Otto’s father and Anne’s grandfather.',
  translation: 'Michael là bố của Otto và là ông nội của Anne.',
};
const alice: FamilyMember = {
  name: 'Alice Betty', fullName: 'Alice Betty Frank', gender: 'female', branch: 'paternal',
  role: 'Grandmother', roleVi: 'Bà nội',
  sentence: 'Anne and Margot called their father’s mother Omi Frank.',
  translation: 'Anne và Margot gọi bà nội là Omi Frank.',
};
const abraham: FamilyMember = {
  name: 'Abraham', fullName: 'Abraham Hollander', gender: 'male', branch: 'maternal',
  role: 'Grandfather', roleVi: 'Ông ngoại',
  sentence: 'Abraham was Edith’s father and Anne’s grandfather.',
  translation: 'Abraham là bố của Edith và là ông ngoại của Anne.',
};
const rosa: FamilyMember = {
  name: 'Rosa', fullName: 'Rosa Hollander', gender: 'female', branch: 'maternal',
  role: 'Grandmother', roleVi: 'Bà ngoại',
  sentence: 'Anne and Margot called their mother’s mother Oma Hollander.',
  translation: 'Anne và Margot gọi bà ngoại là Oma Hollander.',
};
const erich: FamilyMember = {
  name: 'Erich Elias', fullName: 'Erich Elias', gender: 'male', branch: 'paternal',
  role: 'Uncle', roleVi: 'Chồng của cô',
  sentence: 'Erich married Helene. Their sons were Stephan and Bernd.',
  translation: 'Erich kết hôn với Helene. Họ có hai con trai là Stephan và Bernd.',
};
const helene: FamilyMember = {
  name: 'Helene', fullName: 'Helene Frank', gender: 'female', branch: 'paternal',
  role: 'Aunt', roleVi: 'Cô ruột',
  sentence: 'Helene was Otto’s sister. Her sons were Anne’s cousins.',
  translation: 'Helene là em gái của Otto. Hai con trai của cô là anh họ của Anne.',
};
const robert: FamilyMember = {
  name: 'Robert', fullName: 'Robert Frank', gender: 'male', branch: 'paternal',
  role: 'Uncle', roleVi: 'Bác ruột',
  sentence: 'Robert was Otto’s older brother and Anne’s uncle.',
  translation: 'Robert là anh trai của Otto và là bác ruột của Anne.',
};
const herbert: FamilyMember = {
  name: 'Herbert', fullName: 'Herbert Frank', gender: 'male', branch: 'paternal',
  role: 'Uncle', roleVi: 'Chú ruột',
  sentence: 'Herbert was Otto’s younger brother and Anne’s uncle.',
  translation: 'Herbert là em trai của Otto và là chú ruột của Anne.',
};
const otto: FamilyMember = {
  name: 'Otto', fullName: 'Otto Frank', gender: 'male', branch: 'paternal',
  role: 'Father', roleVi: 'Bố',
  sentence: 'Otto and Edith were the parents of Margot and Anne.',
  translation: 'Otto và Edith là bố mẹ của Margot và Anne.',
};
const edith: FamilyMember = {
  name: 'Edith', fullName: 'Edith Hollander', gender: 'female', branch: 'maternal',
  role: 'Mother', roleVi: 'Mẹ',
  sentence: 'Edith was Anne’s mother. She had two brothers and a sister.',
  translation: 'Edith là mẹ của Anne. Bà có hai anh trai và một chị gái.',
};
const julius: FamilyMember = {
  name: 'Julius', fullName: 'Julius Hollander', gender: 'male', branch: 'maternal',
  role: 'Uncle', roleVi: 'Anh của mẹ',
  sentence: 'Julius was Edith’s brother and Anne’s uncle.',
  translation: 'Julius là anh trai của Edith, mẹ của Anne.',
};
const walter: FamilyMember = {
  name: 'Walter', fullName: 'Walter Hollander', gender: 'male', branch: 'maternal',
  role: 'Uncle', roleVi: 'Anh của mẹ',
  sentence: 'Walter was Edith’s brother and Anne’s uncle.',
  translation: 'Walter là anh trai của Edith, mẹ của Anne.',
};
const betti: FamilyMember = {
  name: 'Betti', fullName: 'Betti Hollander', gender: 'female', branch: 'maternal',
  role: 'Aunt', roleVi: 'Chị của mẹ',
  sentence: 'Betti was Edith’s older sister and Anne’s aunt.',
  translation: 'Betti là chị gái của Edith, mẹ của Anne.',
};
const stephan: FamilyMember = {
  name: 'Stephan', fullName: 'Stephan Elias', gender: 'male', branch: 'paternal',
  role: 'Cousin', roleVi: 'Anh họ',
  sentence: 'Stephan was the son of Helene and Erich. Bernd was his brother.',
  translation: 'Stephan là con trai của Helene và Erich. Bernd là em trai của Stephan.',
};
const bernd: FamilyMember = {
  name: 'Bernd', fullName: 'Bernd Elias', gender: 'male', branch: 'paternal',
  role: 'Cousin', roleVi: 'Anh họ',
  sentence: 'Bernd was the son of Helene and Erich. Stephan was his brother.',
  translation: 'Bernd là con trai của Helene và Erich. Stephan là anh trai của Bernd.',
};
const margot: FamilyMember = {
  name: 'Margot', fullName: 'Margot Frank', gender: 'female', branch: 'sibling',
  role: 'Older sister', roleVi: 'Chị gái',
  sentence: 'Margot was Anne’s older sister. Their parents were Otto and Edith.',
  translation: 'Margot là chị gái của Anne. Bố mẹ của hai chị em là Otto và Edith.',
};
const anne: FamilyMember = {
  name: 'Anne', fullName: 'Anne Frank', gender: 'female', branch: 'focus',
  role: 'Main character', roleVi: 'Nhân vật chính',
  sentence: 'Anne was the younger daughter of Otto and Edith. Margot was her sister.',
  translation: 'Anne là con gái út của Otto và Edith. Margot là chị của Anne.',
};

const immediate: Household = { parents: [otto, edith], children: [margot, anne] };
const anneTree: FamilyTree = {
  subject: 'Anne Frank',
  firstName: 'Anne',
  immediateHeading: 'Parents and daughters',
  immediateHeadingVi: 'Bố mẹ và hai chị em',
  sides: [
    {
      surname: 'Frank',
      grandparents: { parents: [michael, alice], children: [robert, otto, herbert, helene] },
      featured: { parents: [erich, helene], children: [stephan, bernd] },
      heading: 'Aunt Helene’s family', headingVi: 'Gia đình cô Helene',
    },
    {
      surname: 'Hollander',
      grandparents: { parents: [abraham, rosa], children: [julius, walter, betti, edith] },
      featured: immediate,
      heading: 'Edith’s family', headingVi: 'Gia đình của Edith',
    },
  ],
  adults: [erich, helene, robert, herbert, otto, edith, julius, walter, betti],
  immediate,
  example: 'Margot is Anne’s older sister.',
  exampleVi: 'Margot là chị gái của Anne.',
  nicknames: 'Omi Frank  ·  Oma Hollander',
  note: 'Anne and Margot called their grandmothers Omi Frank and Oma Hollander. Both Omi and Oma mean “Grandma”.',
  noteVi: 'Anne và Margot gọi bà nội là Omi Frank và bà ngoại là Oma Hollander. Cả Omi và Oma đều có nghĩa là “bà”.',
};

// Only apply the curated tree to this edition. Preserve new or edited source text in the normal reader.
const original = `Alice Betty (Omi Frank) Rosa (Oma Hollander) m. Abraham Hollander m. Michael Frank

Otto m. Edith Robert Helene Herbert Walter Betti Julius m. Erich Elias

Stephan Bernd Margot Anne

About this family tree • 'm.' means 'married to' • Anne and her sister Margot called their grandmothers Omi Frank and Oma Hollander; 'Omi' and 'Oma' mean 'Grandma' (a short word for 'Grandmother')`;
const normalize = (text: string) => text.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();

export function familyTreeFor(book: string, title: string, markdown: string): FamilyTree | null {
  if (!/\banne frank\b/i.test(book) || !/^(?:anne frank(?:['’]s)?\s+)?family tree$/i.test(title.trim())) return null;
  const body = markdown.trim().replace(/^(?:\d{1,3}\s+)?(?:#+\s*)?(?:anne frank['’]s\s+)?family tree\s+/i, '');
  return normalize(body) === normalize(original) ? anneTree : null;
}
