// What the royal film '오늘, 초대' changes on the making screen (pledio-cinema.js), for pledio_royal.html.
// The film itself is drawn by pledio-royal-film.js. Raise ?v= in pledio_royal.html after a change.
(function () {
  const Film = window.PledioRoyalFilm, SLOTS = Film.SLOTS;
  // The letters in the wax seal: what the customer wrote, or the first letter of the given name ('Kim Duri' is D).
  const letter = (own, name) => own || (name.trim().split(/\s+/).pop() || '').slice(0, 1).toUpperCase();

  window.PledioFilmTheme = {
    id: 'royal', Film, page: 'pledio_royal', db: 'pledio_royal', lead: 0, ratio: 16 / 9, music: 'sound.m4a?v=1',
    film: '로열 식전영상', item: 'SIGNATURE 로열 식전영상', short: '로열',
    fields: {
      groom: ['신랑 이름', 12, '김두리'], bride: ['신부 이름', 12, '이하나'], groom_en: ['신랑 영문 이름', 24, 'Kim Duri'], bride_en: ['신부 영문 이름', 24, 'Lee Hana'],
      gi: ['신랑 인장 글자', 2, 'D'], bi: ['신부 인장 글자', 2, 'H'],
      time: ['예식 시간', 12, '오후 1시'], venue: ['예식장', 20, '가나호텔'], hall: ['홀', 20, '그랜드홀'],
      title: ['제목', 10, '오늘, 초대'], gl: ['소개 글', 22, '말보다 먼저 손을 내미는 사람'], bl: ['소개 글', 22, '작은 일에도 크게 웃는 사람'],
      f1: ['편지 첫째 줄', 14, '그날의 우리는'], f2: ['편지 둘째 줄', 14, '아직 몰랐습니다'],
      s1: ['자막', 18, '봄, 처음 걸은 길'], s2: ['자막', 18, '여름, 첫 바다'], s3: ['자막', 18, '가을, 늦은 귀갓길'], s4: ['자막', 18, '겨울, 같은 집'],
      cq: ['자막', 24, '남은 날을 함께 걷자고 했습니다'], cl: ['마지막 자막', 24, '그리고 오늘, 두 사람은'],
      closing: ['마지막 글 첫째 줄', 18, '이제 예식이 시작됩니다'], closing2: ['마지막 글 둘째 줄', 20, '큰 박수로 축하해 주세요']
    },
    // Filled in from the start; the customer may change them.
    preset: ['title', 'closing', 'closing2'],
    names: ['groom', 'bride'], place: ['time', 'venue'], required: ['title', 'gl', 'bl', 'closing'],
    captions: {
      f1: ['first1', 'first2'], f2: ['first1', 'first2'], cq: ['quiet1', 'quiet2'], cl: ['wed1', 'wed2', 'wed3'],
      ...Object.fromEntries([1, 2, 3, 4].map(j => ['s' + j, [`season${j}_1`, `season${j}_2`]]))
    },
    credits: [['신랑 부모님', ''], ['신부 부모님', ''], ['함께해 준 친구들', ''], ['', '그리고 오늘 와 주신 모든 분']],
    scenes: [
      { id: 'letter', name: '초대장', a: 0, b: 24, still: 10.5, art: 'r02' },
      { id: 'groom', name: '신랑 소개', a: 24, b: 32, still: 30, slots: ['groom'], fields: ['gl'], lead: '신랑 혼자 나온 세로 사진이 잘 어울립니다.' },
      { id: 'bride', name: '신부 소개', a: 32, b: 40, still: 38, slots: ['bride'], fields: ['bl'], lead: '신부 혼자 나온 세로 사진이 잘 어울립니다.' },
      { id: 'title', name: '영상 제목', a: 40, b: 48, still: 46, slots: ['couple'], fields: ['title'], lead: '금빛 액자에 걸리는 두 분의 사진입니다. 가로 사진이 잘 어울립니다.' },
      { id: 'first', name: '첫 만남', a: 48, b: 60, slots: ['first1', 'first2'], min: 1, fields: ['f1', 'f2'], lead: '처음 만난 곳이나 그 무렵의 사진을 넣어 주십시오. 왼쪽 편지에 두 줄이 적힙니다.' },
      { id: 'seasons', name: '연애', a: 60, b: 80, slots: SLOTS.slice(5, 13), groups: [1, 2, 3, 4], lead: '네 가지 추억을 고르고, 추억마다 짧은 자막을 하나씩 적어 주십시오.' },
      { id: 'quiet', name: '약속', a: 80, b: 92, slots: ['quiet1', 'quiet2'], min: 1, fields: ['cq'], lead: '촛불 옆에 조용히 놓이는 사진입니다. 프러포즈 무렵의 사진이 잘 어울립니다.' },
      { id: 'wed', name: '웨딩 사진', a: 92, b: 108, slots: ['wed1', 'wed2', 'wed3'], min: 2, fields: ['cl'], lead: '샹들리에가 켜진 뒤 화면 가득 나옵니다. 가로 사진이 잘 어울립니다.' },
      { id: 'guide', name: '예식 초대', a: 108, b: 120, still: 118.4, art: 'r10', lead: '기본 정보에 적은 날짜와 장소가 그대로 나오고, 두 분의 인장이 찍힙니다.' },
      { id: 'credits', name: '감사한 분들', a: 120, b: 132, still: 125.2, art: 'r11', lead: '고마운 분들의 이름이 천천히 올라갑니다.' },
      { id: 'end', name: '예식 시작', a: 132, b: 144, still: 139, art: 'r12', fields: ['closing', 'closing2'], lead: '영상이 끝나면 바로 예식이 시작됩니다.' }
    ],
    order: ['groom', 'bride', 'couple', 'first1', 'season1_1', 'season2_1', 'season3_1', 'season4_1', 'quiet1', 'wed1', 'wed2', 'first2', 'season1_2', 'season2_2', 'season3_2', 'season4_2', 'quiet2', 'wed3'],
    shown(k, val) {
      if (k === 'date') {
        const [y, m, d] = (val('date') || '2027-09-04').split('-').map(Number);
        return { text: `${y}년 ${m}월 ${d}일 ${'일월화수목금토'[new Date(y, m - 1, d).getDay()]}요일`, example: !val('date') };
      }
      if (k === 'gi' || k === 'bi') {
        const mine = letter(val(k), val(k === 'gi' ? 'groom_en' : 'bride_en'));
        return mine ? { text: mine } : val('groom') || val('bride') ? { text: '' } : { text: k === 'gi' ? 'D' : 'H', example: true };
      }
      return null;
    },
    // Lines without a role follow the one above.
    rows: lines => lines.map(([a, b, i, sample]) => [a, b, 'credit' + i, sample]),
    stillAt: { groom_en: 30, bride_en: 38, gi: 19, bi: 19, f1: 54, f2: 54, cl: 106.4 },
    basics: { date: 8, time: 8, venue: 8, hall: 8, groom_en: 1, bride_en: 2 },
    intro: '한 번만 적으면 초대장, 두 분 소개, 예식 안내에 모두 들어갑니다. 사진은 다음 단계에서 등록합니다.',
    basicFields: field => `<div class="c-two">${field('gi') + field('bi')}</div><p class="c-hint" style="margin:-8px 0 16px">금빛 밀랍 인장에 새기는 글자입니다. 비워 두시면 영문 이름에서 이름의 첫 글자를 씁니다. Kim Duri이면 D입니다.</p>`,
    gaps(val) {
      const missing = ['gi', 'bi'].filter(k => !letter(val(k), val(k === 'gi' ? 'groom_en' : 'bride_en')));
      return missing.length ? [{ b: '인장에 새길 글자가 필요합니다', s: '영문 이름이나 인장 글자를 적어 주십시오.', step: 0, key: missing[0], act: '적기' }] : [];
    },
    oneEnglish: '두 분 소개에서 한 분만 영문 이름이 나옵니다.',
    creditHint: '역할을 비우면 윗줄에 이어서 나옵니다. 마지막 줄은 지우거나 바꾸실 수 있습니다.',
    length: '2분 24초'
  };
})();
