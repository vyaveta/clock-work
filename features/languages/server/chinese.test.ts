import assert from "node:assert/strict"
import { describe, it } from "node:test"
import type { Piece } from "../types"
import { judgeFor, readChinese, wordFinder } from "./chinese"
import { characters } from "./graded"

const read = async (text: string) =>
  (await readChinese(text)).map(([part, sound]) => sound ?? part).join(" ")

describe("reading Mandarin", () => {
  it("goes by the words and what is around them", async () => {
    const sentences = {
      "你好，我叫安娜。": "nǐ hǎo ， wǒ jiào ān nà 。",
      "他跑得很快。": "tā pǎo de hěn kuài 。",
      "我得走了。": "wǒ děi zǒu le 。",
      "银行在哪儿？": "yín háng zài nǎ r ？",
      "你行不行？": "nǐ xíng bù xíng ？",
      "他带着手机。": "tā dài zhe shǒu jī 。",
      "音乐很好听，我很快乐。": "yīn yuè hěn hǎo tīng ， wǒ hěn kuài lè 。",
      "长大以后他想当校长。": "zhǎng dà yǐ hòu tā xiǎng dāng xiào zhǎng 。",
      "我们都去首都。": "wǒ men dōu qù shǒu dū 。",
      "请给我一碗面条。": "qǐng gěi wǒ yī wǎn miàn tiáo 。",
    }
    for (const [text, right] of Object.entries(sentences))
      assert.equal(await read(text), right, text)
  })

  it("says the second of a doubled verb lightly", async () => {
    assert.equal(await read("让我看看。"), "ràng wǒ kàn kan 。")
    assert.equal(await read("你去问问他。"), "nǐ qù wèn wen tā 。")
    assert.equal(await read("天天都很忙"), "tiān tiān dōu hěn máng")
    // 问 + 问题 is no doubled verb.
    assert.equal(await read("我问问题。"), "wǒ wèn wèn tí 。")
  })

  it("reads traditional characters as well", async () => {
    assert.equal(await read("這個覺得怎麼樣？"), "zhè ge jué de zěn me yàng ？")
    assert.equal(await read("他看著我。"), "tā kàn zhe wǒ 。")
  })

  it("loses nothing of the text", async () => {
    for (const text of ["", "OK!", "我爱 Pika 😀，真的。", "3月8日"]) {
      const pieces: Piece[] = await readChinese(text)
      assert.equal(pieces.map(([part]) => part).join(""), text)
    }
  })
})

describe("finding the words", () => {
  it("knows names, and the words of the lists", async () => {
    const { words } = await judgeFor(1)
    assert.deepEqual(words("我们学习中文。"), ["我们", "学习", "中文", "。"])
    assert.deepEqual(words("他带着手机。"), ["他", "带", "着", "手机", "。"])
    assert.equal(words("汤姆和玛丽很忙").join("|"), "汤姆|和|玛丽|很|忙")
  })

  it("finds more of them to look up in a conversation", async () => {
    const find = await wordFinder()
    assert.equal(
      find("我们回家吃饭，我来自美国。").join("|"),
      "我们|回家|吃饭|，|我|来自|美国|。"
    )
    // 我的 and 一个 aren't words, whatever the computer says.
    assert.equal(find("这是我的一个朋友").join("|"), "这|是|我|的|一|个|朋友")
    assert.equal(find("請給我菜單").join("|"), "請|給|我|菜單")
  })

  it("doesn't see a word in two others", async () => {
    const { words } = await judgeFor(1)
    const cut = {
      // 大人 is an adult, 说法 a way of putting things and 国有 state-owned.
      她是加拿大人: "她|是|加拿大|人",
      汤姆说法语: "汤姆|说|法语",
      德国有很多城市: "德国|有|很|多|城市",
      // An individual, "extremely" and "a bit".
      我一个人去: "我|一|个|人|去",
      六点二十分: "六|点|二|十|分",
      商店十一点开门: "商店|十|一|点|开|门",
      他被学校开除了: "他|被|学校|开除|了",
      你好像很忙: "你|好像|很|忙",
      我想再见到你: "我|想|再|见到|你",
      她的话很有意思: "她|的|话|很|有意思",
    }
    for (const [text, parts] of Object.entries(cut))
      assert.equal(words(text).join("|"), parts)
    // And sees them where they are.
    const whole = {
      大人们在说话: "大人",
      "你好，我是学生": "你好",
      "明天见，再见！": "再见",
      "你有时间的话，请来我家": "的话",
      如果可能的话我也去: "的话",
      今天十分冷: "十分",
      这是我个人的想法: "个人",
      他有一点儿累: "一点儿",
    }
    for (const [text, word] of Object.entries(whole))
      assert.ok(words(text).includes(word), `${text}: ${words(text)}`)
  })

  it("tells how hard a sentence is for someone", async () => {
    const [beginner, advanced] = await Promise.all([judgeFor(1), judgeFor(7)])
    assert.equal(beginner.hardness("我吃饭。"), 0)
    // 没 is only in the lists as part of 没有.
    assert.equal(beginner.hardness("他今天没来。"), 0)
    assert.ok(beginner.hardness("经济危机影响了企业。") > 5)
    assert.equal(advanced.hardness("经济危机影响了企业。"), 0)
  })
})

describe("the two ways of writing", () => {
  it("are told apart, and mended where they got mixed up", async () => {
    const { toTraditional, toSimplified, mend } = await characters()
    assert.equal([..."学习"].map(toTraditional).join(""), "學習")
    assert.equal([..."學習"].map(toSimplified).join(""), "学习")
    assert.equal(mend("我想要一碗麵。", "Hans"), "我想要一碗面。")
    assert.equal(mend("我們在說话。", "Hant"), "我們在說話。")
    // 皇后 is an empress in both.
    assert.equal(mend("皇后", "Hant"), "皇后")
    // The same character, written in another way.
    assert.equal(mend("妳在那裏看著我。", "Hans"), "你在那里看着我。")
    assert.equal(mend("那裏很遠。", "Hant"), "那裡很遠。")
  })

  it("are converted by the words", async () => {
    const { convert, toMeasure } = await characters()
    const both = {
      面包店: "麵包店",
      见面: "見面",
      只有: "只有",
      干净: "乾淨",
      后天: "後天",
      头发: "頭髮",
      出发: "出發",
    }
    for (const [simplified, traditional] of Object.entries(both)) {
      assert.equal(convert(simplified, "Hant"), traditional)
      assert.equal(convert(traditional, "Hans"), simplified)
    }
    assert.equal(toMeasure("只"), "隻")
    assert.equal(toMeasure("条"), "條")
  })
})
