type QuizItem = {
  /** Асуулт. Дууны тойрогт хоосон, оронд нь file тоглоно. */
  q?: string
  /** Хариулт */
  a: string
  /** Хариултын хажуудах жижиг тайлбар */
  n?: string
  /** Дууны файл */
  f?: string
}
export type QuizRound = { id: 'sound' | 'quote' | 'badly' | 'emoji'; name: string; time: number; desc: string; rules: string[]; items: QuizItem[] }

/** Game 1: Movie Trivia Night. Асуулт, хариулт, хугацааг эндээс засна. Дэлгэцийн загвар public/game1/index.html-д байна. */
export const QUIZ_ROUNDS: QuizRound[] = [
  {
    id: 'sound', name: 'Soundtrack', time: 25,
    desc: 'Домогт киноны аялгууг сонсоод аль кино, цуврал болохыг таа.',
    rules: ['Дуу бүрийг 10 секунд тоглуулна', 'Дуу дууссаны дараа баг 25 секундэд хуудсандаа бичнэ', 'Хариултыг нээхгүй, шууд дараагийн дуу руу орно', 'Кино болон олон ангит кино байж болно'],
    items: [
      { f: 'music/song5.mp3', a: 'Home Alone', n: '1990' },
      { f: 'music/song2.mp3', a: 'Star Wars', n: '1977' },
      { f: 'music/song3.mp3', a: 'Gladiator', n: '«Now We Are Free» · 2000' },
      { f: 'music/song4.mp3', a: 'The Terminator', n: '1984' },
      { f: 'music/song1.mp3', a: 'Friends', n: 'цуврал · 1994' },
    ],
  },
  {
    id: 'quote', name: 'Хэлц үг таах', time: 25,
    desc: 'Алдартай хэлцээс аль кино болохыг таа.',
    rules: ['Хэлц дэлгэц дээр гарна, хөтлөгч дүрийн хоолойг дуурайж уншина', 'Баг 25 секундэд бичнэ'],
    items: [
      { q: 'I’m gonna make him an offer he can’t refuse.', a: 'The Godfather' },
      { q: 'To infinity and beyond!', a: 'Toy Story' },
      { q: 'Merry Christmas, you filthy animal!', a: 'Home Alone' },
      { q: 'On Wednesdays we wear pink.', a: 'Mean Girls' },
      { q: 'My precious…', a: 'Lord of the Rings' },
    ],
  },
  {
    id: 'badly', name: 'Badly Explained', time: 30,
    desc: 'Киноны агуулгыг «үнэн мөртлөө утгагүй» тайлбарласан өгүүлбэрээс кино таа.',
    rules: ['Монгол текст гарна, хөтлөгч трейлерийн хоолойгоор уншина', 'Баг 30 секундэд бичнэ'],
    items: [
      { q: 'Залуу нэг эм уучихаад ажлаасаа гарч, бүх амьдрал нь хуурамч байсныг мэднэ.', a: 'The Matrix' },
      { q: 'Хүү өөрийн ээжийнхээ анхны хайр болчихоод, тэр хайрыг нь яаж ийгээд буцааж өгөх гэж зүтгэнэ.', a: 'Back to the Future' },
      { q: 'Залуу эр аавынхаа үхэлд буруутай гэж бодоод гэрээсээ зугтана. Хоёр залхуу найзтайгаа ажил хийлгүй амьдарсаар байгаад, хуучин найз бүсгүйтэйгээ санамсаргүй таарсны дараа гэртээ буцаж ирээд авга ахаа өөрийнх нь найзуудад хооллуулчихна.', a: 'The Lion King' },
      { q: 'Тахир дутуу эр ажилдаа очоод шинэ бие авчихна. Тэгээд ажил олгогчийнхоо эсрэг тулалдана.', a: 'Avatar' },
      { q: 'Залуу бүсгүй ажилд орохын тулд дүр эсгэж, хадам аавынхаа хамгийн шилдэг ажилтан болчихно. Хадам аав нь мэдээгүй л явна.', a: 'Энэ хүүхнүүд үү!', n: '1963' },
    ],
  },
  {
    id: 'emoji', name: 'Emoji кино', time: 20,
    desc: 'Emoji-оос киноны нэрийг таа.',
    rules: ['Баг 20 секундэд киноны нэрийг бичнэ', 'Дуусахад гүйгчид хуудсыг цуглуулна'],
    items: [
      { q: '⚡👓🧙‍♂️🏰', a: 'Harry Potter' },
      { q: '🟢👹👸🐴', a: 'Shrek' },
      { q: '👱‍♀️💗🏖️👠', a: 'Barbie' },
      { q: '💣👨‍🔬🎩💥', a: 'Oppenheimer' },
      { q: '🚗💨🏎️👨‍👩‍👦', a: 'Fast & Furious' },
    ],
  },
]

export type QuizStep = { label: string; round?: QuizRound; item?: QuizItem }

/** Дэлгэцийн дараалал: нүүр → тойрог бүрийн дүрэм, асуултууд → төгсгөл. Тоглоомын build()-тэй ижил дараалалтай. */
export const QUIZ_STEPS: QuizStep[] = [
  { label: 'Нүүр' },
  ...QUIZ_ROUNDS.flatMap((round) => [
    { label: `${round.name}: дүрэм`, round },
    ...round.items.map((item, i) => ({ label: `${round.name}: асуулт ${i + 1}/${round.items.length}`, round, item })),
  ]),
  { label: 'Төгсгөл' },
]
