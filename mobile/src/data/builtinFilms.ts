import nottingHillRaw from './notting-hill.100ls.json';
import type {
  KeyExpression,
  Movie100LSData,
  MovieScene,
  SubtitleCue,
} from '../types/ls100';

export const BUILTIN_NOTTING_HILL_ID = 'builtin-notting-hill';
export const BUILTIN_DEMO_SHORT_ID = 'builtin-demo-short';

export const NOTTING_HILL_DATA: Movie100LSData =
  nottingHillRaw as Movie100LSData;

const DEMO_SHORT_CUES: SubtitleCue[] = [
  // Scene 1: Morning at the Bookshop (00:00 - 00:25)
  {
    id: 1,
    startMs: 1000,
    endMs: 5200,
    en: 'Good morning! Can I get you a quick cup of coffee before we open?',
    zh: '早上好！开店前要不要先来一杯速冲咖啡？',
    isLyric: false,
  },
  {
    id: 2,
    startMs: 5600,
    endMs: 10100,
    en: 'Yes, please. Half a cup is all I can handle this early.',
    zh: '好的，谢谢。这么早我最多只能喝半杯。',
    isLyric: false,
  },
  {
    id: 3,
    startMs: 10600,
    endMs: 15400,
    en: 'Did you finish sorting the new travel guides for the front window?',
    zh: '橱窗要摆的新旅行指南你整理完了吗？',
    isLyric: false,
  },
  {
    id: 4,
    startMs: 15900,
    endMs: 20400,
    en: 'Almost done. The Italy section still looks a bit crowded.',
    zh: '快好了，意大利那一排看起来还是有点挤。',
    isLyric: false,
  },
  {
    id: 5,
    startMs: 20800,
    endMs: 25000,
    en: 'No worries, let us unlock the door and see who stops by today.',
    zh: '没关系，咱们先开门，看看今天谁会来逛逛。',
    isLyric: false,
  },
  // Scene 2: An Unexpected Visitor (00:30 - 00:55)
  {
    id: 6,
    startMs: 30000,
    endMs: 34400,
    en: 'Excuse me, do you have anything quiet and off the beaten track?',
    zh: '打扰一下，你们这里有没有介绍小众冷门去处的书？',
    isLyric: false,
  },
  {
    id: 7,
    startMs: 34900,
    endMs: 39800,
    en: 'Honestly, that blue paperback is terrible, you would be wasting your money.',
    zh: '说实话，那本蓝色平装书挺烂的，买了纯属浪费钱。',
    isLyric: false,
  },
  {
    id: 8,
    startMs: 40300,
    endMs: 45100,
    en: 'Wait, a bookseller telling me not to buy a book? That is refreshing.',
    zh: '等等，书店老板竟然劝我别买书？这倒挺新鲜的。',
    isLyric: false,
  },
  {
    id: 9,
    startMs: 45600,
    endMs: 50200,
    en: 'Try this one instead. The author actually walked every single trail.',
    zh: '不如试试这本，作者真的把每条小路都亲脚走过一遍。',
    isLyric: false,
  },
  {
    id: 10,
    startMs: 50700,
    endMs: 55000,
    en: 'Sold. Wrap it up before I change my mind.',
    zh: '成交，趁我还没改主意赶紧包起来吧。',
    isLyric: false,
  },
  // Scene 3: Rainy Street Corner (01:00 - 01:25)
  {
    id: 11,
    startMs: 60000,
    endMs: 64300,
    en: 'Oh no, I just spilled orange juice all over your coat!',
    zh: '天哪，我刚把橙汁全洒你外套上了！',
    isLyric: false,
  },
  {
    id: 12,
    startMs: 64800,
    endMs: 69500,
    en: 'Stay calm, it happens. Wait, do you live anywhere near here?',
    zh: '别慌，常有的事。等等，你住得离这儿近吗？',
    isLyric: false,
  },
  {
    id: 13,
    startMs: 70000,
    endMs: 74900,
    en: 'Just across the street, eighteen yards away, the house with the blue door.',
    zh: '就在马路对面十八码远，那栋蓝色大门的房子。',
    isLyric: false,
  },
  {
    id: 14,
    startMs: 75400,
    endMs: 80100,
    en: 'Give me five minutes to rinse this off and I will be out of your hair.',
    zh: '借我五分钟冲一下，马上就不打扰你了。',
    isLyric: false,
  },
  {
    id: 15,
    startMs: 80600,
    endMs: 85000,
    en: 'Take your time. I will put the kettle on while you clean up.',
    zh: '别着急，你去收拾的时候我顺便烧壶热水。',
    isLyric: false,
  },
  // Scene 4: Tea & Small Talk (01:30 - 01:55)
  {
    id: 16,
    startMs: 90000,
    endMs: 94400,
    en: 'Would you like a cup of tea, coffee, or something cold before you head out?',
    zh: '走之前想喝杯茶、咖啡，还是来点冷饮？',
    isLyric: false,
  },
  {
    id: 17,
    startMs: 94900,
    endMs: 99700,
    en: 'Just plain water is fine. Thanks for saving my afternoon.',
    zh: '一杯白水就好，谢谢你拯救了我的下午。',
    isLyric: false,
  },
  {
    id: 18,
    startMs: 100200,
    endMs: 105000,
    en: 'It was surreal running into you twice in one single morning.',
    zh: '一个上午碰见你两次，感觉真有点不真实。',
    isLyric: false,
  },
  {
    id: 19,
    startMs: 105500,
    endMs: 110100,
    en: 'Surreal but nice. I think I will remember this little corner of London.',
    zh: '不真实但很开心，我会记住伦敦这个小角落的。',
    isLyric: false,
  },
  {
    id: 20,
    startMs: 110600,
    endMs: 115000,
    en: 'If you ever need another honest book recommendation, you know where to find me.',
    zh: '以后要是还想听实在的推书建议，你知道去哪儿找我。',
    isLyric: false,
  },
  // Scene 5: Evening Reflection (02:00 - 02:25)
  {
    id: 21,
    startMs: 120000,
    endMs: 124600,
    en: 'You will not believe who walked into our tiny shop earlier today.',
    zh: '你绝对猜不到今天谁走进了咱们这间小书店。',
    isLyric: false,
  },
  {
    id: 22,
    startMs: 125100,
    endMs: 129800,
    en: 'Let me guess, someone looking for a paperback on gardening again?',
    zh: '我猜猜，又是来找园艺平装书的顾客？',
    isLyric: false,
  },
  {
    id: 23,
    startMs: 130300,
    endMs: 135000,
    en: 'Not even close. She actually listened to my advice and bought the hiking book.',
    zh: '差远了。她居然真听进去了我的建议，买走了那本徒步书。',
    isLyric: false,
  },
  {
    id: 24,
    startMs: 135500,
    endMs: 140200,
    en: 'Sounds like a solid day. Shall we lock up and grab dinner down the road?',
    zh: '听起来今天挺顺利的，咱们锁门去街口吃晚饭吧？',
    isLyric: false,
  },
  {
    id: 25,
    startMs: 140700,
    endMs: 145000,
    en: 'Definitely. Tomorrow we start fresh with a brand new window display.',
    zh: '必须的。明天咱们换个全新的橱窗，重新出发。',
    isLyric: false,
  },
];

function buildDemoScenes(): MovieScene[] {
  const defs: {
    index: number;
    title: string;
    titleEn: string;
    summary: string;
    cueStartIndex: number;
    cueEndIndex: number;
    keyExpressions: KeyExpression[];
  }[] = [
    {
      index: 1,
      title: '书店晨间开张',
      titleEn: 'Morning at the Bookshop',
      summary: '开店前的咖啡闲聊与橱窗旅行指南整理',
      cueStartIndex: 0,
      cueEndIndex: 4,
      keyExpressions: [
        {
          phrase: 'all I can handle',
          meaning: '我最多能承受的量（口语连读 all_I，语气轻松带自嘲）',
          workplaceExample:
            'Two back-to-back design reviews is all I can handle before lunch. 午饭前连开两场设计评审已经是我极限了。',
        },
        {
          phrase: 'stop by',
          meaning: '顺路过来坐坐 / 顺道拜访（比 visit 更自然日常）',
          workplaceExample:
            'Feel free to stop by my desk if you have questions about the rollout. 上线有疑问随时顺路来我工位聊。',
        },
      ],
    },
    {
      index: 2,
      title: '意外来客与实在推书',
      titleEn: 'An Unexpected Visitor',
      summary: '书店老板直言劝退烂书，反而赢得访客好感',
      cueStartIndex: 5,
      cueEndIndex: 9,
      keyExpressions: [
        {
          phrase: 'off the beaten track',
          meaning: '小众冷门、鲜为人知的（原指人迹罕至的小路，也可形容独特思路）',
          workplaceExample:
            'Our research team explored a few off-the-beaten-track user segments this quarter. 我们本季度调研了几个比较小众的用户细分群体。',
        },
        {
          phrase: 'That is refreshing',
          meaning: '这倒挺耳目一新 / 很实在（常用于称赞坦诚或打破常规的观点）',
          workplaceExample:
            'It is refreshing to hear such honest feedback during a post-mortem. 复盘会上能听到这么坦诚的反馈真让人耳目一新。',
        },
        {
          phrase: 'before I change my mind',
          meaning: '趁我还没反悔（带幽默感地爽快拍板）',
          workplaceExample:
            'Send over the final proposal today before I change my mind. 今天把终版方案发过来，趁我还没改主意。',
        },
      ],
    },
    {
      index: 3,
      title: '街角橙汁小插曲',
      titleEn: 'Rainy Street Corner',
      summary: '转角打翻橙汁，邀请到蓝色大门小屋清理',
      cueStartIndex: 10,
      cueEndIndex: 14,
      keyExpressions: [
        {
          phrase: 'out of your hair',
          meaning: '不再打扰你 / 不再给你添麻烦（地道习语）',
          workplaceExample:
            'Just confirm these two metrics and I will be right out of your hair. 帮我确认这两个指标，我马上就不打扰你了。',
        },
        {
          phrase: 'put the kettle on',
          meaning: '烧水泡茶（经典英式待客表达，传达放松友好的氛围）',
          workplaceExample:
            'Take five minutes to settle in—I will put the kettle on before our sync. 先花五分钟安顿一下，开同步会前我顺便烧壶水。',
        },
      ],
    },
    {
      index: 4,
      title: '热茶与短暂告别',
      titleEn: 'Tea & Small Talk',
      summary: '轻松寒暄与一句“不真实但很开心”的道别',
      cueStartIndex: 15,
      cueEndIndex: 19,
      keyExpressions: [
        {
          phrase: 'run into someone',
          meaning: '偶遇某人（口语高频短语，注意 run_into 连读）',
          workplaceExample:
            'I ran into the product lead at the conference and we aligned on Q3 goals. 我在大会上偶遇了产品负责人，顺便对齐了 Q3 目标。',
        },
        {
          phrase: 'you know where to find me',
          meaning: '需要帮忙随时找我（温暖且不施压的收尾客套话）',
          workplaceExample:
            'If anything comes up during deployment, you know where to find me. 部署期间要是有突发情况，随时来找我。',
        },
      ],
    },
    {
      index: 5,
      title: '打烊后的复盘',
      titleEn: 'Evening Reflection',
      summary: '傍晚收工聊起今天的奇妙偶遇，相约吃晚饭',
      cueStartIndex: 20,
      cueEndIndex: 24,
      keyExpressions: [
        {
          phrase: 'Not even close',
          meaning: '差远了 / 完全不对（轻快否定对方猜测）',
          workplaceExample:
            'Did the migration take an hour? Not even close—it finished in four minutes. 迁移花了一小时？差远了，四分钟就跑完了。',
        },
        {
          phrase: 'start fresh',
          meaning: '重新出发 / 焕然一新地开始（职场复盘与新周期高频表达）',
          workplaceExample:
            'Let us clear the backlog today so we can start fresh on Monday. 今天把积压清完，周一我们就能轻装重新出发。',
        },
      ],
    },
  ];

  return defs.map((d) => {
    const startMs = DEMO_SHORT_CUES[d.cueStartIndex].startMs;
    const endMs = DEMO_SHORT_CUES[d.cueEndIndex].endMs;
    return {
      id: `scene-${String(d.index).padStart(2, '0')}`,
      index: d.index,
      title: d.title,
      titleEn: d.titleEn,
      summary: d.summary,
      startMs,
      endMs,
      durationSec: Math.max(1, Math.round((endMs - startMs) / 1000)),
      cueStartIndex: d.cueStartIndex,
      cueEndIndex: d.cueEndIndex,
      cueCount: d.cueEndIndex - d.cueStartIndex + 1,
      keyExpressions: d.keyExpressions,
    };
  });
}

const DEMO_SHORT_SCENES = buildDemoScenes();

export const DEMO_SHORT_DATA: Movie100LSData = {
  version: 1,
  movieId: BUILTIN_DEMO_SHORT_ID,
  title: '示例短片 · 伦敦书店',
  titleEn: 'London Bookshop (Demo Short)',
  durationMs: DEMO_SHORT_CUES[DEMO_SHORT_CUES.length - 1].endMs,
  totalCues: DEMO_SHORT_CUES.length,
  totalScenes: DEMO_SHORT_SCENES.length,
  generatedAt: '2026-12-11T00:00:00.000Z',
  aiEnriched: false,
  scenes: DEMO_SHORT_SCENES,
  cues: DEMO_SHORT_CUES,
};

export interface BuiltinFilmSpec {
  id: string;
  title: string;
  titleEn: string;
  badgeText: string;
  description: string;
  sceneCount: number;
  cueCount: number;
  data: Movie100LSData;
}

export const BUILTIN_FILM_SPECS: BuiltinFilmSpec[] = [
  {
    id: BUILTIN_NOTTING_HILL_ID,
    title: NOTTING_HILL_DATA.title,
    titleEn: NOTTING_HILL_DATA.titleEn,
    badgeText: '完整经典电影',
    description: `真实 ${NOTTING_HILL_DATA.scenes.length} 个场景 · ${NOTTING_HILL_DATA.cues.length} 句双语对白 · 初始 0 遍`,
    sceneCount: NOTTING_HILL_DATA.scenes.length,
    cueCount: NOTTING_HILL_DATA.cues.length,
    data: NOTTING_HILL_DATA,
  },
  {
    id: BUILTIN_DEMO_SHORT_ID,
    title: DEMO_SHORT_DATA.title,
    titleEn: DEMO_SHORT_DATA.titleEn,
    badgeText: '轻量示例短片',
    description: `${DEMO_SHORT_DATA.scenes.length} 个字幕场景 · ${DEMO_SHORT_DATA.cues.length} 句真实双语 · 初始 0 遍 · 可与《诺丁山》并存`,
    sceneCount: DEMO_SHORT_DATA.scenes.length,
    cueCount: DEMO_SHORT_DATA.cues.length,
    data: DEMO_SHORT_DATA,
  },
];

export function getBuiltinFilmData(filmId: string): Movie100LSData | null {
  const found = BUILTIN_FILM_SPECS.find((item) => item.id === filmId);
  return found ? found.data : null;
}
