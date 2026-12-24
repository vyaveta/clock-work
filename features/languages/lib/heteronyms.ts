/**
 * Chinese characters with more than one reading. The word lists say how their words are read, and the tool that reads
 * the rest knows more of them, but both leave characters that stand by themselves: 得 is "de" in 他跑得很快 and "děi" in
 * 我得走了. Those are settled here by what is around them. The rules were worked out on sentences of Tatoeba whose
 * pinyin people had checked.
 */

/** A reading, and where it is used: a pattern in which "_" is the place of the character. Without one, everywhere else. */
type Rule = [reading: string, where?: RegExp]

/** For characters that are in no word. The first rule that fits counts. */
const ALONE: Record<string, Rule[]> = {
  得: [
    ["de", /[来去受睡解吃做买走办用拿看听治管忍跑救赶帮到]_了/],
    ["děi", /_了解/],
    ["dé", /_([到了过以奖病分出知名救逞益]|不[到着])|不_/],
    [
      "děi",
      /(^|[\s，。！？、；：,.!?“”「」…我你您他她它们咱谁就还都也必须总真又可许以或姆丽天后前是这那要只需信之常定的])_(?=\p{Script=Han})/u,
    ],
    ["de"],
  ],
  地: [
    [
      "dì",
      /(^|[的个块片该各本当每这那整满遍扫拖种在土完]|(?<!如)此|感觉到)_|_($|[^\p{Script=Han}]|[的下里方是在瓜利之后铁图球区址点位])/u,
    ],
    ["de"],
  ],
  了: [
    ["le", /不了_/],
    [
      "liǎo",
      /[来去受睡解吃做买走办用拿看听治管忍跑救赶帮到]得_|\p{Script=Han}不_|难_$/u,
    ],
    ["le"],
  ],
  过: [
    [
      "guò",
      /(^|[通经超度路越渡穿跨错难不太好把])_|_[去来年节程后于敏世期河马街桥关夜冬境户得]/,
    ],
    ["guo", /\p{Script=Han}_/u],
  ],
  还: [
    [
      "huán",
      /_[给钱书债清回贷款]|[归偿退借]_|(把.+|没|没有|能够|能|要)_($|[^\p{Script=Han}]|[我你他她了上到的])/u,
    ],
    ["hái"],
  ],
  长: [
    ["cháng", /[太很更最好多这那么米度]_/],
    [
      "zhǎng",
      /_([胖高出得在成满着什胡草毛这那了大]|不[大高出])|[校市部船院局队班会处科厅县镇村站店厂团舰机所]_/,
    ],
  ],
  种: [
    [
      "zhǒng",
      /[\d一二两三四五六七八九十几这那哪各每某多数此何品物人特另别同有]_/,
    ],
    ["zhòng", /_[了着的在满植地菜花树瓜豆西橙水草一些]|自己_/],
  ],
  为: [["wéi", /[变奉称视选评任命定分化改译合列作成认以极颇最尤较更甚见而]_/]],
  教: [["jiāo", /_[我你您他她它们过了给书会英法汉日中数]|[来去会能在]_/]],
  假: [["jià", /[度渡请放休病事产婚长年寒暑天周期的个月]_/]],
  数: [["shǔ", /(^|[^多少人次总])_[到着一不了过数]/]],
  发: [["fà", /[头染毫红黑白金银棕秀长短卷理假脱洗]_|_[色型廊]/]],
  空: [["kòng", /[有没抽得]_/]],
  待: [["dāi", /_[在着一会了多过几两三下那这到得]/]],
  倒: [
    ["dǎo", /[摔跌打晕绊推吹滑昏病压撞醉拉卧扑击累放砍难]_|_[下闭霉塌台地在]/],
    ["dào"],
  ],
  干: [["gān", /[弄晒擦吹烘晾喝风饼]_/], ["gàn"]],
  载: [["zài", /_[你我他她它们着有客人]/]],
  行: [["háng", /[一二两三几每这那]_(?![人动])|_[与和间]/], ["xíng"]],
  中: [["zhòng", /[我你他她们没会能刚候]_[了奖毒计弹枪]|票_/]],
  子: [
    ["zǐ", /(^|[男女电原粒离质量因父母独长次])_/],
    ["zi", /\p{Script=Han}_/u],
  ],
  觉: [["jiào", /睡.*_/], ["jué"]],
  切: [["qiē"]],
  应: [["yīng"]],
  粘: [["zhān"]],
  夹: [["jiā"]],
}

/** For characters the tool finds words with that aren't there: 每天都会 has no 都会, a big city, in it. */
const DOUBTED: Record<string, Rule[]> = {
  谁: [["shéi"]],
  喔: [["ō"]],
  了: [["le", /(^|[在我你他她也就还都但，。,])不_/]],
  都: [["dū", /[首京成魔帝古故丰]_|_[市城督柏灵]|大_会/], ["dōu"]],
  只: [
    ["zhǐ", /[这那]_[是有能会要不为在好需剩想]/],
    [
      "zhī",
      /[\d零一二两三四五六七八九十百千万几这那哪每半多某数有]_|[了是]_[大小黑白]?[猫狗鸟虫鸡鸭兔羊猪鼠熊]|_[身字言]/,
    ],
    ["zhǐ"],
  ],
  着: [
    [
      "zháo",
      /[睡找用管够摸猜]不_|[睡找管]得?_($|[^\p{Script=Han}]|了)|_[急火凉]/u,
    ],
    ["zhuó", /为.+_想|(^|[，。,在已就始即])_[手眼]|_[陆装]|[衣附沉执]_/],
    ["zhe"],
  ],
  儿: [
    [
      "r",
      /[点事会块玩好花鸟猫狗片今明昨字门球圈劲味活脸样桃道]_(?![子童女媳歌科])/,
    ],
  ],
}

const reading = (rules: Rule[] | undefined, context: string) =>
  rules?.find(([, where]) => !where || where.test(context))?.[0]

/** The reading of a character that is in no word of the lists. Undefined when nothing is known about it. */
export function settled(
  /** The text in simplified characters. */
  letters: string[],
  at: number,
  /** The tool found no word with it either. */
  alone: boolean
): string | undefined {
  const letter = letters[at]
  if (!ALONE[letter] && !DOUBTED[letter]) return undefined
  // What is close to it is enough to tell.
  const context = `${letters.slice(Math.max(0, at - 12), at).join("")}_${letters.slice(at + 1, at + 7).join("")}`
  return (
    reading(DOUBTED[letter], context) ??
    (alone ? reading(ALONE[letter], context) : undefined)
  )
}

/** Verbs people say twice, to do something for a moment. */
const TWICE = /[看听说想试问走坐玩谈聊尝找写读猜学讲逛歇笑帮]/

/** The second of those two is said lightly: 看看 is "kànkan", while 天天 stays "tiāntiān". */
export const isLight = (letters: string[], at: number) =>
  TWICE.test(letters[at]) &&
  letters[at] === letters[at - 1] &&
  letters[at] !== letters[at - 2]

/** Words of the lists that are two words nearly every time they stand in a sentence. */
const TWO_WORDS = new Set([
  "都会",
  "穿着",
  "得了",
  "一行",
  "着想",
  "着手",
  "着眼",
  "会见",
  "前来",
])

/**
 * Words of the lists that are something else next to certain characters, "_" being the word: 一个人 is one person, and not
 * an individual.
 */
const APART: Record<string, RegExp> = {
  // 你好像 is "you seem", and 再见到 "to see again".
  你好: /_(?![啊吗呀哦呢])(?=\p{Script=Han})/u,
  再见: /_[到过面我你您他她它]|[会能想]_/,
  个人: /[一两三四五六七八九十百千几多这那哪每整半某]_/,
  十分: /[一二两三四五六七八九点]_/,
  一点: /[十零〇]_/,
  有的: /[我你您他她它们常所]_/,
  除了: /开_|_草/,
  得到: /[看听做找办买猜吃觉]_/,
  不见: /[看听望瞧]_/,
  现在: /[出发呈表]_/,
  天上: /每_/,
  晚会: /[今昨明早当]_/,
  有关: /_[门灯机]/,
  // "If" stands before a pause. Elsewhere it is somebody's words.
  的话: /^(?!.*(如果|要是|假如|若)).*(_(?=\p{Script=Han})|[我你您他她们]_[。！？.!?]?$)/u,
}

/** Whether what looks like a word is one there. */
const isApart = (letters: string[], start: number, word: string) =>
  TWO_WORDS.has(word) ||
  Boolean(
    APART[word]?.test(
      `${letters.slice(0, start).join("")}_${letters.slice(start + word.length).join("")}`
    )
  )

/** No word in the lists is longer. */
const LONGEST = 7

/**
 * Splits Chinese into words, given by their lengths: as few as possible, and of those the ones that are learned first.
 * 带着手机 is 带 + 着 + 手机, and not 带 + 着手 + 机.
 */
export function splitWords(
  letters: string[],
  levelOf: (word: string) => number | undefined
): number[] {
  const best: { cost: number; length: number }[] = [{ cost: 0, length: 0 }]
  for (let end = 1; end <= letters.length; end++) {
    best[end] = { cost: Infinity, length: 1 }
    for (let length = 1; length <= Math.min(LONGEST, end); length++) {
      const word = letters.slice(end - length, end).join("")
      const level = levelOf(word)
      if (
        length > 1 &&
        (level === undefined || isApart(letters, end - length, word))
      )
        continue
      const cost = best[end - length].cost + 1 + (level ?? 10) / 50
      if (cost < best[end].cost) best[end] = { cost, length }
    }
  }
  const lengths: number[] = []
  for (let end = letters.length; end > 0; end -= best[end].length)
    lengths.unshift(best[end].length)
  return lengths
}
