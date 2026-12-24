/**
 * Names, and a few more words, that no list of Mandarin words has. Without them 加拿大人 is cut into 加, 拿 and 大人, an
 * adult, and 说法语 has 说法 in it, a way of putting things.
 */
const NAMES = `
美国 Měi guó, 英国 Yīng guó, 法国 Fǎ guó, 德国 Dé guó, 日本 Rì běn, 韩国 Hán guó, 朝鲜 Cháo xiǎn, 泰国 Tài guó
越南 Yuè nán, 印度 Yìn dù, 印度尼西亚 Yìn dù ní xī yà, 马来西亚 Mǎ lái xī yà, 新加坡 Xīn jiā pō, 菲律宾 Fēi lǜ bīn
缅甸 Miǎn diàn, 尼泊尔 Ní bó ěr, 巴基斯坦 Bā jī sī tǎn, 蒙古 Měng gǔ, 俄罗斯 É luó sī, 乌克兰 Wū kè lán
土耳其 Tǔ ěr qí, 伊朗 Yī lǎng, 伊拉克 Yī lā kè, 以色列 Yǐ sè liè, 埃及 Āi jí, 南非 Nán fēi, 摩洛哥 Mó luò gē
阿尔及利亚 Ā ěr jí lì yà, 意大利 Yì dà lì, 西班牙 Xī bān yá, 葡萄牙 Pú táo yá, 希腊 Xī là, 荷兰 Hé lán
比利时 Bǐ lì shí, 瑞士 Ruì shì, 瑞典 Ruì diǎn, 挪威 Nuó wēi, 丹麦 Dān mài, 芬兰 Fēn lán, 冰岛 Bīng dǎo
爱尔兰 Ài ěr lán, 奥地利 Ào dì lì, 波兰 Bō lán, 捷克 Jié kè, 匈牙利 Xiōng yá lì, 加拿大 Jiā ná dà
墨西哥 Mò xī gē, 巴西 Bā xī, 阿根廷 Ā gēn tíng, 智利 Zhì lì, 秘鲁 Bì lǔ, 古巴 Gǔ bā, 澳大利亚 Ào dà lì yà
新西兰 Xīn xī lán, 非洲 Fēi zhōu, 美洲 Měi zhōu, 澳洲 Ào zhōu
台湾 Tái wān, 香港 Xiāng gǎng, 澳门 Ào mén, 北京 Běi jīng, 上海 Shàng hǎi, 广州 Guǎng zhōu, 深圳 Shēn zhèn
云南 Yún nán, 四川 Sì chuān, 福建 Fú jiàn, 广东 Guǎng dōng, 天津 Tiān jīn, 重庆 Chóng qìng, 西安 Xī ān
南京 Nán jīng, 杭州 Háng zhōu, 台北 Tái běi, 东京 Dōng jīng, 京都 Jīng dū, 大阪 Dà bǎn, 北海道 Běi hǎi dào
首尔 Shǒu ěr, 曼谷 Màn gǔ, 伦敦 Lún dūn, 巴黎 Bā lí, 柏林 Bó lín, 罗马 Luó mǎ, 莫斯科 Mò sī kē
纽约 Niǔ yuē, 华盛顿 Huá shèng dùn, 波士顿 Bō shì dùn, 洛杉矶 Luò shān jī, 旧金山 Jiù jīn shān
悉尼 Xī ní, 长城 Cháng chéng, 长江 Cháng jiāng, 黄河 Huáng hé, 故宫 Gù gōng
英语 Yīng yǔ, 法语 Fǎ yǔ, 德语 Dé yǔ, 日语 Rì yǔ, 韩语 Hán yǔ, 俄语 É yǔ, 泰语 Tài yǔ, 越南语 Yuè nán yǔ
西班牙语 Xī bān yá yǔ, 葡萄牙语 Pú táo yá yǔ, 意大利语 Yì dà lì yǔ, 阿拉伯语 Ā lā bó yǔ, 拉丁语 Lā dīng yǔ
英文 Yīng wén, 法文 Fǎ wén, 德文 Dé wén, 日文 Rì wén
春节 Chūn jié, 中秋节 Zhōng qiū jié, 国庆节 Guó qìng jié, 端午节 Duān wǔ jié, 圣诞节 Shèng dàn jié
今晚 jīn wǎn, 昨晚 zuó wǎn, 明晚 míng wǎn, 今早 jīn zǎo, 明早 míng zǎo, 见到 jiàn dào, 大使馆 dà shǐ guǎn
`

/** Each with its syllables, one for every character. */
export const UNLISTED = NAMES.trim()
  .split(/\s*[,\n]\s*/)
  .map((line): [word: string, sounds: string[]] => {
    const [word, ...sounds] = line.split(" ")
    return [word, sounds]
  })
