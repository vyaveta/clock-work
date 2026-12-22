/**
 * The ready-made stations. Every track is on Wikimedia Commons, which allows playing its files from another site as
 * long as each licence is followed: the player shows the artist and the licence, and links to the file's page.
 * To add a track, take its MP3 address and licence from that page.
 */
import { commonsPage, type Track } from "./track"

function track(
  file: string,
  title: string,
  artist: string,
  seconds: number,
  license: string,
  licenseUrl: string,
  url: string
): Track {
  return {
    id: file,
    title,
    artist,
    seconds,
    license,
    licenseUrl,
    url,
    page: commonsPage(file),
  }
}

export type Station = {
  id: string
  label: string
  about: string
  tracks: Track[]
}

export const STATIONS: Station[] = [
  {
    id: "lofi",
    label: "Lo-fi beats",
    about: "Mellow beats to study to",
    tracks: [
      track(
        "Purrple Cat - Green Tea.ogg",
        "Green Tea",
        "Purrple Cat",
        197,
        "CC BY 4.0",
        "https://creativecommons.org/licenses/by/4.0",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/a/a0/Purrple_Cat_-_Green_Tea.ogg/Purrple_Cat_-_Green_Tea.ogg.mp3"
      ),
      track(
        "Purrple Cat - Cloud Watching.ogg",
        "Cloud Watching",
        "Purrple Cat",
        168,
        "CC BY 4.0",
        "https://creativecommons.org/licenses/by/4.0",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/8/8c/Purrple_Cat_-_Cloud_Watching.ogg/Purrple_Cat_-_Cloud_Watching.ogg.mp3"
      ),
      track(
        "Purrple Cat - Snow Angels.ogg",
        "Snow Angels",
        "Purrple Cat",
        222,
        "CC BY 4.0",
        "https://creativecommons.org/licenses/by/4.0",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/2/29/Purrple_Cat_-_Snow_Angels.ogg/Purrple_Cat_-_Snow_Angels.ogg.mp3"
      ),
      track(
        "Purrple Cat - Walking to the Park at 3 A.M.ogg",
        "Walking to the Park at 3 A.M",
        "Purrple Cat",
        202,
        "CC BY 4.0",
        "https://creativecommons.org/licenses/by/4.0",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/5/53/Purrple_Cat_-_Walking_to_the_Park_at_3_A.M.ogg/Purrple_Cat_-_Walking_to_the_Park_at_3_A.M.ogg.mp3"
      ),
      track(
        "Purrple Cat - Cozy Fireplace.ogg",
        "Cozy Fireplace",
        "Purrple Cat",
        112,
        "CC BY 4.0",
        "https://creativecommons.org/licenses/by/4.0",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/5/53/Purrple_Cat_-_Cozy_Fireplace.ogg/Purrple_Cat_-_Cozy_Fireplace.ogg.mp3"
      ),
      track(
        "Purrple Cat - Indigo Dreams.ogg",
        "Indigo Dreams",
        "Purrple Cat",
        179,
        "CC BY 4.0",
        "https://creativecommons.org/licenses/by/4.0",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/8/8c/Purrple_Cat_-_Indigo_Dreams.ogg/Purrple_Cat_-_Indigo_Dreams.ogg.mp3"
      ),
      track(
        "Purrple Cat - Turtle Sandbox.ogg",
        "Turtle Sandbox",
        "Purrple Cat",
        164,
        "CC BY 4.0",
        "https://creativecommons.org/licenses/by/4.0",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/6/67/Purrple_Cat_-_Turtle_Sandbox.ogg/Purrple_Cat_-_Turtle_Sandbox.ogg.mp3"
      ),
      track(
        "Purrple Cat - Learning to Love Myself.ogg",
        "Learning to Love Myself",
        "Purrple Cat",
        233,
        "CC BY 4.0",
        "https://creativecommons.org/licenses/by/4.0",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/8/8c/Purrple_Cat_-_Learning_to_Love_Myself.ogg/Purrple_Cat_-_Learning_to_Love_Myself.ogg.mp3"
      ),
      track(
        "Purrple Cat - Cold Hands.ogg",
        "Cold Hands",
        "Purrple Cat",
        179,
        "CC BY 4.0",
        "https://creativecommons.org/licenses/by/4.0",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/2/24/Purrple_Cat_-_Cold_Hands.ogg/Purrple_Cat_-_Cold_Hands.ogg.mp3"
      ),
      track(
        "Purrple Cat - Box of Kittens.ogg",
        "Box of Kittens",
        "Purrple Cat",
        197,
        "CC BY 4.0",
        "https://creativecommons.org/licenses/by/4.0",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/c/c2/Purrple_Cat_-_Box_of_Kittens.ogg/Purrple_Cat_-_Box_of_Kittens.ogg.mp3"
      ),
      track(
        "Purrple Cat - Bloom.ogg",
        "Bloom",
        "Purrple Cat",
        151,
        "CC BY 4.0",
        "https://creativecommons.org/licenses/by/4.0",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/b/b5/Purrple_Cat_-_Bloom.ogg/Purrple_Cat_-_Bloom.ogg.mp3"
      ),
      track(
        "Purrple Cat - Disassociate.ogg",
        "Disassociate",
        "Purrple Cat",
        179,
        "CC BY 4.0",
        "https://creativecommons.org/licenses/by/4.0",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/4/4d/Purrple_Cat_-_Disassociate.ogg/Purrple_Cat_-_Disassociate.ogg.mp3"
      ),
      track(
        "Sappheiros - Perspective (Lofi Hip Hop).ogg",
        "Perspective",
        "Sappheiros",
        137,
        "CC BY 3.0",
        "https://creativecommons.org/licenses/by/3.0",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/0/09/Sappheiros_-_Perspective_%28Lofi_Hip_Hop%29.ogg/Sappheiros_-_Perspective_%28Lofi_Hip_Hop%29.ogg.mp3"
      ),
      track(
        "Raspberrymusic - Lofi Hip Hop Upbeat.ogg",
        "Lofi Hip Hop Upbeat",
        "raspberrymusic",
        134,
        "CC BY 4.0",
        "https://creativecommons.org/licenses/by/4.0",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/a/ad/Raspberrymusic_-_Lofi_Hip_Hop_Upbeat.ogg/Raspberrymusic_-_Lofi_Hip_Hop_Upbeat.ogg.mp3"
      ),
    ],
  },
  {
    id: "calm",
    label: "Calm",
    about: "Soft instrumentals",
    tracks: [
      track(
        "Study And Relax by Kevin MacLeod.ogg",
        "Study and Relax",
        "Kevin MacLeod",
        223,
        "CC BY 4.0",
        "https://creativecommons.org/licenses/by/4.0",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/9/9c/Study_And_Relax_by_Kevin_MacLeod.ogg/Study_And_Relax_by_Kevin_MacLeod.ogg.mp3"
      ),
      track(
        "Clean Soul (ISRC USUAN1300033).mp3",
        "Clean Soul",
        "Kevin MacLeod (incompetech.com)",
        307,
        "CC BY 3.0",
        "https://creativecommons.org/licenses/by/3.0",
        "https://upload.wikimedia.org/wikipedia/commons/f/f7/Clean_Soul_%28ISRC_USUAN1300033%29.mp3"
      ),
      track(
        "Shores of Avalon (ISRC USUAN1100633).mp3",
        "Shores of Avalon",
        "Kevin MacLeod (incompetech.com)",
        236,
        "CC BY 3.0",
        "https://creativecommons.org/licenses/by/3.0",
        "https://upload.wikimedia.org/wikipedia/commons/0/0e/Shores_of_Avalon_%28ISRC_USUAN1100633%29.mp3"
      ),
      track(
        "On the Passing of Time (ISRC USUAN1100520).mp3",
        "On the Passing of Time",
        "Kevin MacLeod (incompetech.com)",
        225,
        "CC BY 3.0",
        "https://creativecommons.org/licenses/by/3.0",
        "https://upload.wikimedia.org/wikipedia/commons/b/b8/On_the_Passing_of_Time_%28ISRC_USUAN1100520%29.mp3"
      ),
      track(
        "Moonstone (ISRC USUAN1100145).mp3",
        "Moonstone",
        "Kevin MacLeod (incompetech.com)",
        255,
        "CC BY 3.0",
        "https://creativecommons.org/licenses/by/3.0",
        "https://upload.wikimedia.org/wikipedia/commons/5/5a/Moonstone_%28ISRC_USUAN1100145%29.mp3"
      ),
      track(
        "Dreams Become Real (ISRC USUAN1500027).mp3",
        "Dreams Become Real",
        "Kevin MacLeod (incompetech.com)",
        410,
        "CC BY 3.0",
        "https://creativecommons.org/licenses/by/3.0",
        "https://upload.wikimedia.org/wikipedia/commons/c/cd/Dreams_Become_Real_%28ISRC_USUAN1500027%29.mp3"
      ),
      track(
        "Meditation Impromptu 02 (ISRC USUAN1100162).mp3",
        "Meditation Impromptu 02",
        "Kevin MacLeod (incompetech.com)",
        249,
        "CC BY 3.0",
        "https://creativecommons.org/licenses/by/3.0",
        "https://upload.wikimedia.org/wikipedia/commons/0/09/Meditation_Impromptu_02_%28ISRC_USUAN1100162%29.mp3"
      ),
      track(
        "Relaxing Piano Music (ISRC USUAN1500075).mp3",
        "Relaxing Piano Music",
        "Kevin MacLeod (incompetech.com)",
        1494,
        "CC BY 3.0",
        "https://creativecommons.org/licenses/by/3.0",
        "https://upload.wikimedia.org/wikipedia/commons/2/21/Relaxing_Piano_Music_%28ISRC_USUAN1500075%29.mp3"
      ),
      track(
        "Peace of Mind (ISRC USUAN1200099).mp3",
        "Peace of Mind",
        "Kevin MacLeod (incompetech.com)",
        2158,
        "CC BY 3.0",
        "https://creativecommons.org/licenses/by/3.0",
        "https://upload.wikimedia.org/wikipedia/commons/c/c8/Peace_of_Mind_%28ISRC_USUAN1200099%29.mp3"
      ),
    ],
  },
  {
    id: "classical",
    label: "Classical",
    about: "Chopin, Satie and Debussy",
    tracks: [
      track(
        "Satie Gymnopedie No 1 performed by Michael Laucke.flac",
        "Gymnopédie No. 1",
        "Erik Satie, played by Michael Laucke",
        172,
        "Public domain",
        "",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/a/a6/Satie_Gymnopedie_No_1_performed_by_Michael_Laucke.flac/Satie_Gymnopedie_No_1_performed_by_Michael_Laucke.flac.mp3"
      ),
      track(
        "Chopin - Nocturne No. 2 in E-flat major, Op. 9 No. 2 (Frank Levy).flac",
        "Nocturne No. 2 in E-flat major, Op. 9 No. 2",
        "Frédéric Chopin, played by Frank Levy",
        271,
        "Public domain",
        "",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/8/89/Chopin_-_Nocturne_No._2_in_E-flat_major%2C_Op._9_No._2_%28Frank_Levy%29.flac/Chopin_-_Nocturne_No._2_in_E-flat_major%2C_Op._9_No._2_%28Frank_Levy%29.flac.mp3"
      ),
      track(
        "Clair de Lune by Claude Debussy (1905, piano solo).opus",
        "Clair de lune",
        "Claude Debussy",
        276,
        "Public domain",
        "",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/6/67/Clair_de_Lune_by_Claude_Debussy_%281905%2C_piano_solo%29.opus/Clair_de_Lune_by_Claude_Debussy_%281905%2C_piano_solo%29.opus.mp3"
      ),
      track(
        "Chopin - Nocturne No. 20 in C-sharp minor, B. 49 (Frank Levy).flac",
        "Nocturne No. 20 in C-sharp minor",
        "Frédéric Chopin, played by Frank Levy",
        225,
        "Public domain",
        "",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/f/fc/Chopin_-_Nocturne_No._20_in_C-sharp_minor%2C_B._49_%28Frank_Levy%29.flac/Chopin_-_Nocturne_No._20_in_C-sharp_minor%2C_B._49_%28Frank_Levy%29.flac.mp3"
      ),
      track(
        "Satie Gymnopedie No 3 performed by Michael Laucke.flac",
        "Gymnopédie No. 3",
        "Erik Satie, played by Michael Laucke",
        123,
        "Public domain",
        "",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/d/db/Satie_Gymnopedie_No_3_performed_by_Michael_Laucke.flac/Satie_Gymnopedie_No_3_performed_by_Michael_Laucke.flac.mp3"
      ),
      track(
        "Chopin - Nocturne No. 8 in D-flat major, Op. 27 No. 2 (Frank Levy).flac",
        "Nocturne No. 8 in D-flat major, Op. 27 No. 2",
        "Frédéric Chopin, played by Frank Levy",
        378,
        "Public domain",
        "",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/3/31/Chopin_-_Nocturne_No._8_in_D-flat_major%2C_Op._27_No._2_%28Frank_Levy%29.flac/Chopin_-_Nocturne_No._8_in_D-flat_major%2C_Op._27_No._2_%28Frank_Levy%29.flac.mp3"
      ),
      track(
        "Chopin - Nocturne No. 1 in B-flat minor, Op. 9 No. 1 (Olga Gurevich).flac",
        "Nocturne No. 1 in B-flat minor, Op. 9 No. 1",
        "Frédéric Chopin, played by Olga Gurevich",
        337,
        "Public domain",
        "",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/6/63/Chopin_-_Nocturne_No._1_in_B-flat_minor%2C_Op._9_No._1_%28Olga_Gurevich%29.flac/Chopin_-_Nocturne_No._1_in_B-flat_minor%2C_Op._9_No._1_%28Olga_Gurevich%29.flac.mp3"
      ),
      track(
        "Chopin - Nocturne No. 19 in E minor, Op. 72 No. 1 (Luke Faulkner).flac",
        "Nocturne No. 19 in E minor, Op. 72 No. 1",
        "Frédéric Chopin, played by Luke Faulkner",
        273,
        "Public domain",
        "",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/2/2c/Chopin_-_Nocturne_No._19_in_E_minor%2C_Op._72_No._1_%28Luke_Faulkner%29.flac/Chopin_-_Nocturne_No._19_in_E_minor%2C_Op._72_No._1_%28Luke_Faulkner%29.flac.mp3"
      ),
      track(
        "Chopin - Nocturne No. 10 in A-flat major, Op. 32 No. 2 (Olga Gurevich).flac",
        "Nocturne No. 10 in A-flat major, Op. 32 No. 2",
        "Frédéric Chopin, played by Olga Gurevich",
        343,
        "Public domain",
        "",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/7/7c/Chopin_-_Nocturne_No._10_in_A-flat_major%2C_Op._32_No._2_%28Olga_Gurevich%29.flac/Chopin_-_Nocturne_No._10_in_A-flat_major%2C_Op._32_No._2_%28Olga_Gurevich%29.flac.mp3"
      ),
    ],
  },
  {
    id: "rain",
    label: "Rain",
    about: "Rain and thunder, no music",
    tracks: [
      track(
        "Rain against the window.ogg",
        "Rain against the window",
        "cori",
        82,
        "Public domain",
        "",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/4/41/Rain_against_the_window.ogg/Rain_against_the_window.ogg.mp3"
      ),
      track(
        "Calm rain.wav",
        "Calm rain",
        "Zuvji",
        600,
        "CC BY-SA 4.0",
        "https://creativecommons.org/licenses/by-sa/4.0",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/c/cf/Calm_rain.wav/Calm_rain.wav.mp3"
      ),
      track(
        "Light Rain Distant Thunder July 5th 2016.wav",
        "Light rain, distant thunder",
        "kvgarlic (freesound.org)",
        110,
        "CC0",
        "https://creativecommons.org/publicdomain/zero/1.0/deed.en",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/b/b6/Light_Rain_Distant_Thunder_July_5th_2016.wav/Light_Rain_Distant_Thunder_July_5th_2016.wav.mp3"
      ),
      track(
        "Urban Street on a Rainy Afternoon.flac",
        "Rainy afternoon in the city",
        "Extemporalist",
        1800,
        "CC0",
        "https://creativecommons.org/publicdomain/zero/1.0/deed.en",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/8/8c/Urban_Street_on_a_Rainy_Afternoon.flac/Urban_Street_on_a_Rainy_Afternoon.flac.mp3"
      ),
      track(
        "Rain thunder and birds.ogg",
        "Rain, thunder and birds",
        "ezwa",
        134,
        "Public domain",
        "",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/a/ab/Rain_thunder_and_birds.ogg/Rain_thunder_and_birds.ogg.mp3"
      ),
      track(
        "Falling Rain SFX 1 2016-11-19.oga",
        "Falling rain",
        "valvalion",
        4334,
        "CC BY 3.0",
        "https://creativecommons.org/licenses/by/3.0",
        "https://upload.wikimedia.org/wikipedia/commons/transcoded/4/4f/Falling_Rain_SFX_1_2016-11-19.oga/Falling_Rain_SFX_1_2016-11-19.oga.mp3"
      ),
    ],
  },
]
