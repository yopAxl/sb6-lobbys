import type { Streamer } from '@/lib/types';

export const TAG = 'SB6';
export const REGION = 'americas';
export const PLATFORM = 'la1';

export interface RawStreamerEntry {
  nombre: string;
  riotId: string;
}

export const RAW_STREAMERS: Record<string, RawStreamerEntry> = {
  sazzlg: { nombre: 'SazzLG', riotId: 'Rey Muxe#SB6' },
  empanadiita: { nombre: 'Empanadiita', riotId: 'Capitan Pe#SB6' },
  eskuiro: { nombre: 'Eskuiro', riotId: 'Eskuiro#SB6' },
  anzarethlol: { nombre: 'Anzareth', riotId: 'Anzareth#SB6' },
  instinctwnl: { nombre: 'Instinctwnl', riotId: 'Lobby Admin#SB6' },
  galileojames: { nombre: 'Galileojames', riotId: 'Leche Geriatrica#SB6' },
  grelllol: { nombre: 'Grelllol', riotId: 'Chrollo Lucilfer#SB6' },
  fallen_iv4: { nombre: 'Fallen_IV4', riotId: 'Fallen iv4#SB6' },
  kerrizzz: { nombre: 'Kerrizzz', riotId: 'witchblades#SB6' },
  kid: { nombre: 'Kid', riotId: 'doryunnim#SB6' },
  kendalvz: { nombre: 'Kendalvz', riotId: 'Kendalvz#SB6' },
  charolon: { nombre: 'Charolon', riotId: 'Charolon#SB6' },
  kvothert: { nombre: 'Kvothe RT', riotId: 'Kvothe#SB6' },
  shanksggs: { nombre: 'shanksggs', riotId: 'Shankš#SB6' },
  kantoshi: { nombre: 'Kantoshi', riotId: 'Kantoshi#SB6' },
  emarlinlol: { nombre: 'Emarlin_lol', riotId: 'EMARLINLOL#SB6' },
  sky: { nombre: 'sky', riotId: 'skygiu#SB6' },
  raysitolol: { nombre: 'Raysito', riotId: 'Stella#SB6' },
  adrianmisalchicha: { nombre: 'adrianmisalchicha', riotId: 'evelyn#SB6' },
  elblulol: { nombre: 'ElBluLol', riotId: 'Naafiri God#SB6' },
  thetyraph: { nombre: 'Thetyraph', riotId: 'Chacallenger#SB6' },
  yayo: { nombre: 'Yayo', riotId: 'gol#SB6' },
  hexed: { nombre: 'Hexed', riotId: 'ana puas#SB6' },
  dashtroy: { nombre: 'Dashtroy', riotId: 'Pulpo#SB6' },
  casti: { nombre: 'Casti', riotId: 'Meitt Casti#SB6' },
  juansete: { nombre: 'Juansete', riotId: 'El Cosquillas#SB6' },
  rbunu: { nombre: 'bunu', riotId: 'Bunu#SB6' },
  ikisake: { nombre: 'iKisake', riotId: 'Still4YouYS#SB6' },
  mocca: { nombre: 'Mocca', riotId: 'Cachorrita qlona#SB6' },
  hanzo: { nombre: 'Hanzo', riotId: 'Rapunzel#SB6' },
  amor: { nombre: 'Amor', riotId: 'Amor#SB6' },
  lyonfaker: { nombre: 'Lyonfaker', riotId: 'Paste de Irelia#SB6' },
  riku777uwu: { nombre: 'riku777uwu', riotId: 'SMURF CAT 676767#SB6' },
  fortyonevayne: { nombre: 'FortyOneVayne', riotId: 'Lieless Vayne#SB6' },
  challenq1: { nombre: 'challenq1', riotId: 'Ariel#SB6' },
  dazaxdaza: { nombre: 'DAZAxDaza', riotId: 'Daza#SB6' },
  foxyadc: { nombre: 'FoxyADC', riotId: 'Lost Bow#SB6' },
  zeypherlol: { nombre: 'Zeypherlol', riotId: 'RyuDkno#SB6' },
  adnext: { nombre: 'ADNext', riotId: 'Next#SB6' },
  imrick: { nombre: 'Im Rick', riotId: 'Im Rick#SB6' },
  murillosama: { nombre: 'MurilloSama', riotId: 'MuriDad#SB6' },
  davidnannini: { nombre: 'David Nannini', riotId: 'VENECAN AD KING#SB6' },
  skyy: { nombre: 'skyy', riotId: 'Skyy#SB6' },
  reinnlol: { nombre: 'ReinnLol', riotId: 'REIN#SB6' },
  mwf: { nombre: 'Mwf', riotId: 'MwfwM#SB6' },
  zelt: { nombre: 'Zelt', riotId: 'Zelt#SB6' },
  caresapo: { nombre: 'caresapo', riotId: 'BesoArcoiris#SB6' },
  verixpr: { nombre: 'Verix_pr', riotId: 'irelio#SB6' },
  glifos: { nombre: 'Glifos', riotId: 'Glifos#SB6' },
  madhusito: { nombre: 'Madhusito', riotId: 'El Mercenario#SB6' },
  linkaless: { nombre: 'link_aless', riotId: 'This is Aless#SB6' },
  destiny: { nombre: 'Destiny', riotId: 'Destiny#SB6' },
  azrvelxyz: { nombre: 'Azrvelxyz', riotId: 'AZRVEL#SB6' },
  keyarga: { nombre: 'Keyarga', riotId: 'Keyarga#SB6' },
  pejcado: { nombre: 'pejcado', riotId: 'Veimon#SB6' },
  greyker: { nombre: 'GreyKer_', riotId: 'I Miss Her#SB6' },
  dhaosk: { nombre: 'Dhaosk', riotId: 'Spwn Shark#SB6' },
  alitan: { nombre: 'Alitan', riotId: 'Cenicienta#SB6' },
  juanoxoxo: { nombre: 'juanoxoxo', riotId: 'Juanoxoxo#SB6' },
  juaneirotv: { nombre: 'JuaneiroTV', riotId: 'SheSaysCondiii#SB6' },
  leo: { nombre: 'leo', riotId: 'El 22#SB6' },
  pastelero: { nombre: 'pastelero', riotId: 'La Masa Ardiente#SB6' },
  ear: { nombre: 'ƒëär', riotId: 'ｓｕｎｂａｔｈｉｎｇ#SB6' },
  papisosa: { nombre: 'PapiSosa', riotId: 'Top20 SoloQ#SB6' },
  yilbernc1: { nombre: 'yilbernc1', riotId: 'KASSAWINN#SB6' },
  narckgamer05: { nombre: 'NarckGamer05', riotId: 'Narck#SB6' },
  godkonga: { nombre: 'GodKongA', riotId: 'GodKongA#SB6' },
  fripleee: { nombre: 'Friple', riotId: 'Tijuana jungler#SB6' },
  psycraw: { nombre: 'Psycraw', riotId: 'KingSlayer#SB6' },
  hezk: { nombre: 'hezk', riotId: 'preso pluma#SB6' },
  luk: { nombre: 'Luk', riotId: 'Luk#SB6' },
  azraelv: { nombre: 'Azrael V', riotId: 'AzraelitoHot#SB6' },
  alexintheskyy: { nombre: 'alexintheskyy', riotId: 'Heaven#SB6' },
  godles: { nombre: 'Godles', riotId: 'Godles#SB6' },
  maiquiyo: { nombre: 'maiquiyo', riotId: 'Pocahontas#SB6' },
  blindwalker: { nombre: 'Blind Walker', riotId: 'Shiro#SB6' },
  elmalito1: { nombre: 'elmalito1', riotId: 'PeakEloNa#SB6' },
  leo_: { nombre: 'Leo', riotId: 'szsLeonidas#SB6' },
  kaeluxu: { nombre: 'kaeluxu', riotId: 'Still With You#SB6' },
  alezz: { nombre: 'Alezz', riotId: 'SIX SEVENLEZZ#SB6' },
  newvedeta: { nombre: 'NewVedeta', riotId: 'LoveYouMajo#SB6' },
  scenari0: { nombre: 'Scenari0', riotId: 'TheMask#SB6' },
  ermoke: { nombre: 'ermoke', riotId: 'El Ratoide#SB6' },
  dxgo: { nombre: 'Dxgo', riotId: '1Dxgo#SB6' },
  '21souls': { nombre: '21souls', riotId: '21souls#SB6' },
  boo: { nombre: 'boo', riotId: 'Blancanieves#SB6' },
  guntlol: { nombre: 'GUNT_lol', riotId: 'Lord Gravedigger#SB6' },
  attisackerman: { nombre: 'Attis Ackerman', riotId: 'Attis#SB6' },
  lazckyr: { nombre: 'Lazckyr', riotId: 'IRELKING#SB6' },
  shintalx: { nombre: 'Shintalx', riotId: 'Ram En Sukulo#SB6' },
  ifrix: { nombre: 'iFrix', riotId: 'iFrix#SB6' },
  stepz2: { nombre: 'stepz2', riotId: 'painn#SB6' },
  deadlymarkkk: { nombre: 'DeadlyMarkkk', riotId: 'i see you#SB6' },
  el10: { nombre: 'El 10', riotId: 'El 10#SB6' },
  element: { nombre: 'Element', riotId: 'Element#SB6' },
  julix: { nombre: 'Julix', riotId: 'Julix638#SB6' },
  daelogdcd: { nombre: 'Daelo GD CD', riotId: 'Daelo GGs#SB6' },
  rodrigolicon: { nombre: 'Rodrigo Licón', riotId: 'YamaguchiTadashi#SB6' },
  rouseki: { nombre: 'Rouseki', riotId: 'LFT Rouseki#SB6' },
  masorco: { nombre: 'Masorco', riotId: 'Shaken espresso#SB6' },
  crawl: { nombre: 'Crawl', riotId: 'Crawl#SB6' },
  chuichai: { nombre: 'Chuichai', riotId: 'Chuichai#SB6' },
  devost: { nombre: 'Devost', riotId: 'Devost#SB6' },
  juansegm: { nombre: 'JuanseGm', riotId: 'Kledofilo#SB6' },
  xuwei: { nombre: 'Xu Wei', riotId: 'DOMINICAN PAPI#SB6' },
  xtian: { nombre: 'xtian', riotId: 'Snape Bellako#SB6' },
  paolo: { nombre: 'Paolo', riotId: 'Paolo#SB6' },
  lolyaboku: { nombre: 'LoLYaboku', riotId: 'LoLYaboku#SB6' },
  khulerlol: { nombre: 'khuler_lol', riotId: 'Khulersiño#SB6' },
  shapeless: { nombre: 'Shapeless', riotId: 'ttv shapelesslol#SB6' },
  xxgilyt: { nombre: 'xxgilyt', riotId: 'payn xxgilyt#SB6' },
  ansur99: { nombre: 'Ansur99', riotId: 'Ansur99#SB6' },
  ejay: { nombre: 'Ejay', riotId: 'Ejay#SB6' },
  blitzolol: { nombre: 'Blitzolol_', riotId: 'Elias Ainsworth#SB6' },
  tsundahri: { nombre: 'Tsundahri', riotId: 'Tsundahri#SB6' },
  showam1: { nombre: 'ShowAm1', riotId: 'MINOXIDIL#SB6' },
  migajita1: { nombre: 'Migajita1', riotId: 'Milpajinha#SB6' },
  thepunisher: { nombre: 'The Punisher', riotId: 'Danny Phantom#SB6' },
  cesaroxx: { nombre: 'Cesaroxx_', riotId: 'Onichanroxx#SB6' },
  bolaa7: { nombre: 'boLaa_7', riotId: 'Omar Camacho#SB6' },
  yuyisaky: { nombre: 'yuyisaky', riotId: 'Ferxxo Pro Max#SB6' },
  zenix654: { nombre: 'zenix654', riotId: 'Zenix#SB6' },
  ttvnanosauriu1: { nombre: 'TTV NanoSauriu1', riotId: 'TTV NanoSauriu1#SB6' },
  botaure: { nombre: 'BotAure', riotId: 'iHateYuumi#SB6' },
  melodiasttv: { nombre: 'MelodiasTTV', riotId: 'Melodiasttv#SB6' },
  dimitrylol11: { nombre: 'dimitrylol11', riotId: 'Dimitrylol#SB6' },
  laloplay: { nombre: 'Laloplay_', riotId: 'Laloplay#SB6' },
  adlercass: { nombre: 'Adlercass', riotId: 'Adlercass#SB6' },
  kam: { nombre: 'Kam', riotId: 'SICKO MODE#SB6' },
  xavi: { nombre: 'Xavi', riotId: 'BornInCostaRica#SB6' },
  erk: { nombre: 'Erk', riotId: 'Radiohead#SB6' },
  anitanana: { nombre: 'anitanana', riotId: 'Ana Belén#SB6' },
  chikoflamer: { nombre: 'ChikoFlamer', riotId: 'Cristo Rey#SB6' },
  soymamuu: { nombre: 'soymamuu', riotId: 'Cupcake#SB6' },
  zeromeow23: { nombre: 'ZeroMeow23', riotId: 'ZeroManos#SB6' },
  axel: { nombre: 'axel', riotId: 'Kray#SB6' },
  cralexgaming: { nombre: 'Cralexgaming', riotId: 'The PUSHnisher#SB6' },
  seshulol: { nombre: 'Seshulol', riotId: 'SeshuGod#SB6' },
  cutyy: { nombre: 'CUTYY', riotId: 'MiCausaCuty#SB6' },
  protegod: { nombre: 'Protegod', riotId: 'Protedeodo#SB6' },
  qwermiguel: { nombre: 'Qwermiguel', riotId: 'NasserElSIONbaty#SB6' },
  eljostiv: { nombre: 'eljostiv', riotId: 'RANK 1 YI#SB6' },
  honguitosenpai: { nombre: 'HonguitoSenpai', riotId: 'HonguitoSexpai#SB6' },
  blinkvt: { nombre: 'blink_vt', riotId: 'Eliponcia#SB6' },
  ratth: { nombre: 'ratth', riotId: 'Besler#SB6' },
  nidapusi: { nombre: 'nidapusi', riotId: 'I Nidapusi#SB6' },
  victorvelazco: { nombre: 'Victor Velazco', riotId: 'Vicenteg#SB6' },
  blurelle: { nombre: 'blurelle', riotId: 'babygirl#SB6' },
  kase: { nombre: 'Kase', riotId: 'Kase#SB6' },
  victordrako: { nombre: 'VictorDrako', riotId: 'DrakusGatus Memo#SB6' },
  j4red: { nombre: 'j4red', riotId: 'j4red#SB6' },
  jonni: { nombre: 'Jonni', riotId: 'Let me miss her#SB6' },
  sbarrera: { nombre: 'SBarrera', riotId: 'Barrier#SB6' },
  jimrsng: { nombre: 'JimRsng', riotId: 'El Ajedreclsta#SB6' },
  arcdow: { nombre: 'Arcdow', riotId: 'Toru Oikawa#SB6' },
  wisu: { nombre: 'wisu', riotId: 'Ratoncita qlona#SB6' },
  pelirrojolol: { nombre: 'pelirrojo_lol', riotId: 'Pelirrojo#SB6' },
  turcoserafan: { nombre: 'TurcoSerafan', riotId: 'TurcoSerafan#SB6' },
  franex: { nombre: 'Franex', riotId: 'Franex#SB6' },
  derecktegusta: { nombre: 'derecktegusta', riotId: 'Derecktegusta#SB6' },
  riftsidericky: { nombre: 'RiftSideRicky', riotId: 'ElRickyRicon#SB6' },
  nezubv: { nombre: 'nezuBv', riotId: '3AM#SB6' },
  yuiodp: { nombre: 'YuioDP', riotId: 'PepitoBello#SB6' },
  perez: { nombre: 'Pérez', riotId: 'Pérez#SB6' },
  linker308: { nombre: 'Linker308', riotId: 'Linker308#SB6' },
  naru: { nombre: 'Naru', riotId: 'depressed mid#SB6' },
  midalia: { nombre: 'Midalia', riotId: 'Midalia#SB6' },
  njodrn: { nombre: 'Njodrn', riotId: 'Chadpybara#SB6' },
  gladiadorsos: { nombre: 'Gladiadorsos', riotId: 'Gladiadorsos#SB6' },
  ilunsx: { nombre: 'iLunSx_', riotId: 'PapiPollo#SB6' },
  lrkerfa: { nombre: 'LR KERFA', riotId: 'Papi de muxes#SB6' },
  sammja: { nombre: 'SammJA', riotId: 'NuncaMeBaño69#SB6' },
  alfyyuwu: { nombre: 'alfyy_uwu', riotId: 'Alfyy#SB6' },
  aliencitocat: { nombre: 'aliencitocat', riotId: 'Aliencito Cat#SB6' },
  papay1ta: { nombre: 'PAPAY1TA', riotId: 'EL JUBILADO#SB6' },
  lord: { nombre: 'Lord', riotId: 'EstralCoStreamer#SB6' },
  bonnivii: { nombre: 'bonnivii', riotId: 'Absent#SB6' },
  pprodi: { nombre: 'pprodi', riotId: 'Pprodikaiser#SB6' },
  danael: { nombre: 'danael', riotId: 'Shogun Ceanataur#SB6' },
  tadeoswar: { nombre: '᲼᲼᲼᲼᲼᲼', riotId: 'TadeosWar#SB6' },
  photis: { nombre: 'Photis', riotId: 'TermoZulia#SB6' },
  poeticdisaster: { nombre: 'poeticdisaster', riotId: 'Poetic Disaster#SB6' },
  mercyplays: { nombre: 'MercyPlays', riotId: 'Best teemo#SB6' },
  paky: { nombre: 'paky', riotId: 'Juliiiana#SB6' },
  valkyfamily: { nombre: 'Valkyfamily', riotId: 'Valkyfamily#SB6' },
  valkirianlol: { nombre: 'valkirian_lol', riotId: 'Valkirian#SB6' },
  mei: { nombre: 'Mei', riotId: 'Manhattan Cafe#SB6' },
  blunart: { nombre: 'Blunart', riotId: 'Blunart#SB6' },
  sweeho: { nombre: 'sweeho', riotId: 'NO TILT NT XDD#SB6' },
  dantler: { nombre: 'Dantler', riotId: 'Dantler#SB6' },
  abbypunpun: { nombre: 'abbypunpun', riotId: 'EnfermitaMntal#SB6' },
  embeejayz: { nombre: 'embeejayz', riotId: 'Shacosteño#SB6' },
  misstakesmx: { nombre: 'misstakesmx', riotId: 'misstakes#SB6' },
  cruxo0: { nombre: 'CruXo0', riotId: 'el Padre arbol#SB6' },
  smokerviloria: { nombre: 'Smoker_viloria', riotId: 'dejadeYORICKear#SB6' },
  tokyo: { nombre: 'Tokyo', riotId: 'Señor Pelón#SB6' },
  kuzeshizuka: { nombre: '⸸𝕬𝖓𝖎𝖙𝖆𝖑𝖆𝖍𝖚𝖊𝖗𝖋𝖆𝖓𝖆⸸', riotId: 'Kuze Shizuka#SB6' },
  baraaoivt: { nombre: 'BaraAoiVT', riotId: 'Super OTP#SB6' },
  benjink8: { nombre: 'Benjink8', riotId: 'Benjink8#SB6' },
  bunnita: { nombre: 'Bunnita ♡', riotId: 'Sylveon#SB6' },
  camiil0l: { nombre: 'CamiiL0L', riotId: 'CamiiL0L#SB6' },
  daocatt: { nombre: 'daocatt', riotId: 'DaoCatt#SB6' },
  elmasguapo: { nombre: 'EL MAS GUAPO', riotId: 'El mas guapo#SB6' },
  frsfiora: { nombre: 'FRSFiora', riotId: 'JustOneHand#SB6' },
  joffrg: { nombre: 'joffrg', riotId: 'Joff#SB6' },
  maisaymeow: { nombre: 'maisaymeow', riotId: 'Say rosadita#SB6' },
  melojos: { nombre: 'Melojos', riotId: 'HIKKUUU#SB6' },
  piqueos: { nombre: 'Piqueos', riotId: 'ORDIOSSS#SB6' },
  piwolol1: { nombre: 'piwolol1', riotId: 'Piwo#SB6' },
  pochoroses: { nombre: 'Pocho Roses', riotId: 'PochoBoom#SB6' },
  stalkerunicorn: { nombre: 'StalkerUnicorn_', riotId: 'Stalker Unicorn#SB6' },
  vibes: { nombre: 'Vibes', riotId: 'Vibes#SB6' },
};

/**
 * Normalizes text for accent-insensitive, case-insensitive comparison.
 */
export function normalizeText(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Returns a visually readable display name, falling back to `login`
 * when `nombre` is empty or contains only invisible/filler characters (e.g. tadeoswar).
 */
export function getSafeDisplayName(login: string, nombre: string): string {
  const cleaned = nombre
    .replace(/[\s\u00A0\u200B-\u200D\uFEFF\u115F\u1160\u3164\uFFA0\u2800᲼]/g, '')
    .trim();

  if (!cleaned || !/[\p{L}\p{N}]/u.test(cleaned)) {
    return login;
  }
  return nombre.trim();
}

export const STREAMERS: Record<string, Streamer> = Object.fromEntries(
  Object.entries(RAW_STREAMERS).map(([login, entry]) => [
    login,
    {
      login,
      nombre: entry.nombre,
      displayName: getSafeDisplayName(login, entry.nombre),
      riotId: entry.riotId,
    },
  ])
);

export const ALL_STREAMERS: Streamer[] = Object.values(STREAMERS);

const riotIdIndex = new Map<string, Streamer>();
for (const streamer of ALL_STREAMERS) {
  riotIdIndex.set(normalizeText(streamer.riotId), streamer);
}

export function getStreamerByLogin(login: string): Streamer | undefined {
  const key = login.trim().toLowerCase();
  return STREAMERS[key];
}

export function getStreamerByRiotId(riotId: string): Streamer | undefined {
  return riotIdIndex.get(normalizeText(riotId));
}
