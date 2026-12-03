import type { Streamer } from '@/lib/types';

export const TAG = 'SB6';
export const REGION = 'americas';
export const PLATFORM = 'la1';

export interface RawStreamerEntry {
  nombre: string;
  riotId: string;
}

export const RAW_STREAMERS: Record<string, RawStreamerEntry> = {
  madhusito: { nombre: 'Madhusito', riotId: 'El Mercenario#SB6' },
  sazzlg: { nombre: 'SazzLG', riotId: 'Rey Muxe#SB6' },
  grelllol: { nombre: 'Grelllol', riotId: 'Chrollo Lucilfer#SB6' },
  fallen_iv4: { nombre: 'Fallen_IV4', riotId: 'Fallen iv4#SB6' },
  empanadiita: { nombre: 'Empanadiita', riotId: 'Capitan Pe#SB6' },
  lolcharolon: { nombre: 'lolCharolon', riotId: 'Charolon#SB6' },
  kid_05: { nombre: 'Kid_05', riotId: 'doryunnim#SB6' },
  kendalvz: { nombre: 'Kendalvz', riotId: 'Kendalvz#SB6' },
  xzdestiny: { nombre: 'xzDestiny', riotId: 'Destiny#SB6' },
  azrvelxyz: { nombre: 'Azrvelxyz', riotId: 'AZRVEL#SB6' },
  fearmg: { nombre: 'FearMG', riotId: 'ｓｕｎｂａｔｈｉｎｇ#SB6' },
  stepz2: { nombre: 'stepz2', riotId: 'painn#SB6' },
  deadlymarkkk: { nombre: 'DeadlyMarkkk', riotId: 'i see you#SB6' },
  zenix654: { nombre: 'Zenix654', riotId: 'Zenix#SB6' },
  eskuiro: { nombre: 'Eskuiro', riotId: 'Eskuiro#SB6' },
  anzarethlol: { nombre: 'Anzareth', riotId: 'Anzareth#SB6' },
  instinctwnl: { nombre: 'Instinctwnl', riotId: 'Lobby Admin#SB6' },
  galileojames: { nombre: 'Galileojames', riotId: 'Leche Geriatrica#SB6' },
  kerrizzz: { nombre: 'Kerrizzz', riotId: 'witchblades#SB6' },
  ratthh_: { nombre: 'Ratthh_', riotId: 'Besler#SB6' },
  kvothe_rt: { nombre: 'Kvothe_RT', riotId: 'Kvothe#SB6' },
  shanksggs: { nombre: 'Shanksggs', riotId: 'Shankš#SB6' },
  kantoshi_lol: { nombre: 'Kantoshi_lol', riotId: 'Kantoshi#SB6' },
  emarlin_lol: { nombre: 'Emarlin_lol', riotId: 'EMARLINLOL#SB6' },
  skygiu: { nombre: 'SkyGiu', riotId: 'skygiu#SB6' },
  raysitolol: { nombre: 'Raysitolol', riotId: 'Stella#SB6' },
  adrianmisalchicha: { nombre: 'Adrianmisalchicha', riotId: 'evelyn#SB6' },
  elblulol: { nombre: 'ElBluLol', riotId: 'Naafiri God#SB6' },
  thetyraph: { nombre: 'Thetyraph', riotId: 'Chacallenger#SB6' },
  bejjaniii: { nombre: 'Bejjaniii', riotId: 'gol#SB6' },
  hexed_d: { nombre: 'Hexed_d', riotId: 'ana puas#SB6' },
  dashtroy5: { nombre: 'Dashtroy5', riotId: 'Pulpo#SB6' },
  lolcasti: { nombre: 'lolCasti', riotId: 'Meitt Casti#SB6' },
  juanssete: { nombre: 'JuanSSete', riotId: 'El Cosquillas#SB6' },
  rbunu: { nombre: 'rBunu', riotId: 'Bunu#SB6' },
  ikisake: { nombre: 'iKisake', riotId: 'Still4YouYS#SB6' },
  moccasweetie: { nombre: 'MoccaSweetie', riotId: 'Cachorrita qlona#SB6' },
  hanzo_xo: { nombre: 'Hanzo_xo', riotId: 'Rapunzel#SB6' },
  amor: { nombre: 'Amor', riotId: 'Amor#SB6' }, //kick streamer
  lyonfaker: { nombre: 'Lyonfaker', riotId: 'Paste de Irelia#SB6' },
  rikushowtime: { nombre: 'RikuShowtime', riotId: 'SMURF CAT 676767#SB6' },
  fortyonevayne: { nombre: 'FortyOneVayne', riotId: 'Lieless Vayne#SB6' },
  challenq1: { nombre: 'Challenq1', riotId: 'Ariel#SB6' },
  dazaxdaza: { nombre: 'DAZAxDaza', riotId: 'Daza#SB6' },
  foxyadc: { nombre: 'FoxyADC', riotId: 'Lost Bow#SB6' },
  zeypherlol: { nombre: 'Zeypherlol', riotId: 'RyuDkno#SB6' },
  adnext2: { nombre: 'ADNext2', riotId: 'Next#SB6' },
  imrick25: { nombre: 'imRick25', riotId: 'Pikachu con ketchum#SB6' },
  murillosamalol: { nombre: 'MurilloSamalol', riotId: 'MuriDad#SB6' },
  nanniniadc: { nombre: 'NanniniADC', riotId: 'VENECAN AD KING#SB6' },
  iskyxlol: { nombre: 'Skyylol', riotId: 'Skyy#SB6' },
  reinnlol: { nombre: 'ReinnLol', riotId: 'REIN#SB6' },
  mawuf: { nombre: 'Mawuf', riotId: 'MwfwM#SB6' },
  zeltgg: { nombre: 'ZeltGG', riotId: 'Zelt#SB6' },
  caresapo: { nombre: 'Caresapo', riotId: 'BesoArcoiris#SB6' },
  verix_pr: { nombre: 'Verix_pr', riotId: 'irelio#SB6' },
  glifos: { nombre: 'Glifos', riotId: 'Glifos#SB6' },
  link_aless: { nombre: 'Link_aless', riotId: 'This is Aless#SB6' },
  keyargabtw: { nombre: 'Keyargabtw', riotId: 'Keyarga#SB6' },
  pejcado: { nombre: 'pejcado', riotId: 'Veimon#SB6' },
  greyker_: { nombre: 'GreyKer_', riotId: 'I Miss Her#SB6' },
  dhaoskk: { nombre: 'Dhaoskk', riotId: 'Spwn Shark#SB6' },
  alitann: { nombre: 'Alitann', riotId: 'Cenicienta#SB6' },
  juanoxoxo: { nombre: 'Juanoxoxo', riotId: 'Juanoxoxo#SB6' },
  juaneirotv: { nombre: 'JuaneiroTV', riotId: 'SheSaysCondiii#SB6' },
  pastelero_yuuta: { nombre: 'Pastelero_Yuuta', riotId: 'La Masa Ardiente#SB6' },
  papisosa: { nombre: 'PapiSosa', riotId: 'Top20 SoloQ#SB6' },
  yilbernc1: { nombre: 'yilbernc1', riotId: 'KASSAWINN#SB6' },
  narckgamer05: { nombre: 'NarckGamer05', riotId: 'Narck#SB6' },
  godkonga: { nombre: 'GodKongA', riotId: 'GodKongA#SB6' },
  fripleee: { nombre: 'Fripleee', riotId: 'Tijuana jungler#SB6' },
  psycraw_: { nombre: 'Psycraw_', riotId: 'KingSlayer#SB6' },
  '1hekz': { nombre: '1Hezk', riotId: 'preso pluma#SB6' },
  luk_x19: { nombre: 'Luk_x19', riotId: 'Luk#SB6' },
  azraelvhouse: { nombre: 'AzraelVHouse', riotId: 'AzraelitoHot#SB6' },
  alexintheskyy: { nombre: 'Alexintheskyy', riotId: 'Heaven#SB6' },
  godlesgg: { nombre: 'Godlesgg', riotId: 'Godles#SB6' },
  maiquiyo: { nombre: 'Maiquiyo', riotId: 'Pocahontas#SB6' },
  blindwalkerlol_: { nombre: 'Blind Walker', riotId: 'Shiro#SB6' },
  elmalito1: { nombre: 'elmalito1', riotId: 'PeakEloNa#SB6' },
  szsleonidas: { nombre: 'szsLeonidas', riotId: 'szsLeonidas#SB6' },
  kaeluxu: { nombre: 'Kaeluxu', riotId: 'Still With You#SB6' },
  alezzlol: { nombre: 'AlezzLoL', riotId: 'SIX SEVENLEZZ#SB6' },
  newvedeta: { nombre: 'NewVedeta', riotId: 'LoveYouMajo#SB6' },
  scenari0_0: { nombre: 'Scenari0_0', riotId: 'TheMask#SB6' },
  ermokelol: { nombre: 'ErmokeLol', riotId: 'El Ratoide#SB6' },
  '1dxgo': { nombre: '1Dxgo', riotId: '1Dxgo#SB6' },
  '21souls': { nombre: '21souls', riotId: '21souls#SB6' },
  ichiboo_: { nombre: 'Ichiboo_', riotId: 'Blancanieves#SB6' },
  gunt_lol: { nombre: 'GUNT_lol', riotId: 'Lord Gravedigger#SB6' },
  attis_1: { nombre: 'Attis_1', riotId: 'Attis#SB6' },
  lazckyr: { nombre: 'Lazckyr', riotId: 'IRELKING#SB6' },
  shintalx: { nombre: 'Shintalx', riotId: 'Ram En Sukulo#SB6' },
  ifrix21: { nombre: 'iFrix21', riotId: 'iFrix#SB6' },
  miguelito0629: { nombre: 'Miguelito0629', riotId: 'El 10#SB6' },
  elementvps: { nombre: 'ElementVPs', riotId: 'Element#SB6' },
  julix638: { nombre: 'Julix638', riotId: 'Julix#SB6' },
  daeloggs: { nombre: 'Daelo_ggs', riotId: 'Daelo GGs#SB6' },
  licon03_: { nombre: 'Licon03_', riotId: 'YamaguchiTadashi#SB6' },
  rouseki: { nombre: 'Rouseki', riotId: 'LFT Rouseki#SB6' },
  masorco: { nombre: 'Masorco', riotId: 'Shaken espresso#SB6' },
  crawlcium: { nombre: 'Crawl', riotId: 'Crawl#SB6' }, // streamer kick
  suicideee3: { nombre: 'Suicideee3', riotId: 'Chuichai#SB6' },
  zdevost: { nombre: 'zDevost', riotId: 'Devost#SB6' },
  juansegm: { nombre: 'JuanseGm', riotId: 'Kledofilo#SB6' },
  xuwei_lol: { nombre: 'XuWei_lol', riotId: 'DOMINICAN PAPI#SB6' },
  xtian1406: { nombre: 'Xtian1406', riotId: 'Snape Bellako#SB6' },
  paolorlol: { nombre: 'Paolorlol', riotId: 'Paolo#SB6' },
  lolyaboku: { nombre: 'LoLYaboku', riotId: 'LoLYaboku#SB6' },
  khuler_lol: { nombre: 'khuler_lol', riotId: 'Khulersiño#SB6' },
  shapelesslol: { nombre: 'Shapelesslol', riotId: 'ttv shapelesslol#SB6' },
  xxgilyt: { nombre: 'xxGilyt', riotId: 'payn xxgilyt#SB6' },
  ansur99: { nombre: 'Ansur99', riotId: 'Ansur99#SB6' },
  eutopinho: { nombre: 'Eutopinho', riotId: 'Ejay#SB6' },
  blitzolol_: { nombre: 'Blitzolol_', riotId: 'Elias Ainsworth#SB6' },
  tsundahri: { nombre: 'Tsundahri', riotId: 'Tsundahri#SB6' },
  showam1: { nombre: 'ShowAm1', riotId: 'MINOXIDIL#SB6' },
  migajita1: { nombre: 'Migajita1', riotId: 'Milpajinha#SB6' },
  dany_marshal: { nombre: 'Dany_Marshal', riotId: 'Danny Phantom#SB6' },
  cesaroxx: { nombre: 'Cesaroxx', riotId: 'Onichanroxx#SB6' }, // streamer kick
  bolaa_7: { nombre: 'boLaa_7', riotId: 'Omar Camacho#SB6' },
  liljeepx: { nombre: 'lilJeepx', riotId: 'Ferxxo Pro Max#SB6' },
  nanosauriu1: { nombre: 'NanoSauriu1', riotId: 'TTV NanoSauriu1#SB6' },
  botaure: { nombre: 'BotAure', riotId: 'iHateYuumi#SB6' },
  melodiasttv: { nombre: 'MelodiasTTV', riotId: 'Melodiasttv#SB6' },
  dimitrylol11: { nombre: 'Dimitrylol11', riotId: 'Dimitrylol#SB6' },
  laloplay_: { nombre: 'Laloplay_', riotId: 'Laloplay#SB6' },
  adlercass: { nombre: 'Adlercass', riotId: 'Adlercass#SB6' },
  rinside_: { nombre: 'Rinside_', riotId: 'SICKO MODE#SB6' },
  xavier793: { nombre: 'Xavier793', riotId: 'BornInCostaRica#SB6' },
  erk_lol: { nombre: 'Erk_lol', riotId: 'Radiohead#SB6' },
  anitanana: { nombre: 'anitanana', riotId: 'Ana Belén#SB6' },
  chikoflamer: { nombre: 'ChikoFlamer', riotId: 'Cristo Rey#SB6' },
  soymamuu: { nombre: 'SoyMamuu', riotId: 'Cupcake#SB6' },
  zeromeow23: { nombre: 'ZeroMeow23', riotId: 'ZeroManos#SB6' },
  eiesed: { nombre: 'Elesed', riotId: 'Kray#SB6' },
  cralexgaming: { nombre: 'Cralexgaming', riotId: 'The PUSHnisher#SB6' },
  seshulol: { nombre: 'Seshulol', riotId: 'SeshuGod#SB6' },
  cutyjrr: { nombre: 'cutyjrr', riotId: 'MiCausaCuty#SB6' }, // streamer kick
  protegod: { nombre: 'Protegod', riotId: 'Protedeodo#SB6' },
  qwermiguel: { nombre: 'Qwermiguel', riotId: 'NasserElSIONbaty#SB6' },
  eljostiv: { nombre: 'eljostiv', riotId: 'RANK 1 YI#SB6' },
  honguitosenpai: { nombre: 'HonguitoSenpai', riotId: 'HonguitoSexpai#SB6' },
  blink_vt: { nombre: 'Blink_VT', riotId: 'Eliponcia#SB6' },
  nidapusi: { nombre: 'Nidapusi', riotId: 'I Nidapusi#SB6' },
  elvictoriosog: { nombre: 'ElVictoriosoG', riotId: 'Vicenteg#SB6' },
  blurelle: { nombre: 'Blurelle', riotId: 'babygirl#SB6' },
  kaselol1: { nombre: 'Kaselol1', riotId: 'Kase#SB6' },
  victordrako: { nombre: 'VictorDrako', riotId: 'DrakusGatus Memo#SB6' },
  jared_plz: { nombre: 'Jared_Plz', riotId: 'j4red#SB6' },
  jonnijuro: { nombre: 'Jonnijuro', riotId: 'Let me miss her#SB6' },
  granbarrera: { nombre: 'GranBarrera', riotId: 'Barrier#SB6' },
  jimrsng: { nombre: 'JimRsng', riotId: 'El Ajedreclsta#SB6' },
  arcdow: { nombre: 'Arcdow', riotId: 'Toru Oikawa#SB6' },
  wis_u: { nombre: 'Wis_u', riotId: 'Ratoncita qlona#SB6' },
  pelirrojo_lol: { nombre: 'Pelirrojo_lol', riotId: 'Pelirrojo#SB6' },
  turcoserafan: { nombre: 'TurcoSerafan', riotId: 'TurcoSerafan#SB6' },
  '1franex': { nombre: '1Franex', riotId: '1franex#SB6' },
  derecktegusta: { nombre: 'derecktegusta', riotId: 'Derecktegusta#SB6' },
  riftsidericky: { nombre: 'RiftSideRicky', riotId: 'ElRickyRicon#SB6' },
  nezu8v: { nombre: 'Nezu8v', riotId: 'nezu8v#SB6' },
  yuiodp: { nombre: 'YuioDP', riotId: 'PepitoBello#SB6' },
  perezl0l: { nombre: 'PerezL0L', riotId: 'Pérez#SB6' },
  linker308: { nombre: 'Linker308', riotId: 'Linker308#SB6' },
  mistnaru: { nombre: 'MistNaru', riotId: 'depressed mid#SB6' },
  midalia: { nombre: 'Midalia', riotId: 'Midalia#SB6' },
  njodrn: { nombre: 'Njodrn', riotId: 'Chadpybara#SB6' },
  gladiadorsos: { nombre: 'Gladiadorsos', riotId: 'Gladiadorsos#SB6' },
  ilunsx_: { nombre: 'iLunSx_', riotId: 'PapiPollo#SB6' },
  kerfazzz: { nombre: 'Kerfazzz', riotId: 'Papi de muxes#SB6' },
  sammjauwu: { nombre: 'SammJAUwU', riotId: 'NuncaMeBaño69#SB6' },
  alfyy_uwu: { nombre: 'Alfyy_uwu', riotId: 'Alfyy#SB6' },
  aliencitocat: { nombre: 'Aliencitocat', riotId: 'Aliencito Cat#SB6' },
  papay1ta: { nombre: 'PAPAY1TA', riotId: 'EL JUBILADO#SB6' },
  lordsito_: { nombre: 'Lordsito_', riotId: 'EstralCoStreamer#SB6' },
  bonnivii: { nombre: 'Bonnivii', riotId: 'Absent#SB6' },
  pprodi: { nombre: 'Pprodi', riotId: 'Pprodikaiser#SB6' },
  xdanael: { nombre: 'xDanael', riotId: 'Shogun Ceanataur#SB6' },
  tadeoswar: { nombre: 'TadeosWar', riotId: 'TadeosWar#SB6' },
  phootis: { nombre: 'Phootis', riotId: 'TermoZulia#SB6' },
  poeticdisaster: { nombre: 'poeticdisaster', riotId: 'Poetic Disaster#SB6' },
  mercyplaystw: { nombre: 'MercyPlaysTW', riotId: 'Mercyplays#SB6' },
  x__paky: { nombre: 'x__Paky', riotId: 'Juliiiana#SB6' },
  valkyfamily: { nombre: 'Valkyfamily', riotId: 'Valkyfamily#SB6' },
  valkirian_lol: { nombre: 'valkirian_lol', riotId: 'Valkirian#SB6' },
  minmei_: { nombre: 'Minmei_', riotId: 'Manhattan Cafe#SB6' },
  blunart: { nombre: 'Blunart', riotId: 'Blunart#SB6' },
  sweehoo: { nombre: 'Sweehoo', riotId: 'NO TILT NT XDD#SB6' },
  idantler: { nombre: 'iDantler', riotId: 'Dantler#SB6' },
  abbypunpun: { nombre: 'abbypunpun', riotId: 'EnfermitaMntal#SB6' },
  embeejayz: { nombre: 'embeejayz', riotId: 'Shacosteño#SB6' },
  misstakesmx: { nombre: 'misstakesmx', riotId: 'misstakes#SB6' },
  cruxo0: { nombre: 'CruXo0', riotId: 'el Padre arbol#SB6' },
  smoker_viloria: { nombre: 'Smoker_viloria', riotId: 'dejadeYORICKear#SB6' },
  tokyouo: { nombre: 'Tokyouo', riotId: 'Señor Pelón#SB6' },
  anitalahuerfanitta: { nombre: 'AnitaLaHuerfanitta', riotId: 'Kuze Shizuka#SB6' },
  baraaoivt: { nombre: 'BaraAoiVT', riotId: 'Super OTP#SB6' },
  benjink8: { nombre: 'Benjink8', riotId: 'Benjink8#SB6' },
  bunnita: { nombre: 'Bunnita', riotId: 'Sylveon#SB6' },
  camiil0l: { nombre: 'CamiiL0L', riotId: 'CamiiL0L#SB6' },
  daocatt: { nombre: 'Daocatt', riotId: 'Daocatt#SB6' },
  manjarreslol: { nombre: 'MANJARRESLOL', riotId: 'El mas guapo#SB6' },
  frsfiora: { nombre: 'FRSFiora', riotId: 'JustOneHand#SB6' },
  joffrg: { nombre: 'Joffrg', riotId: 'Joff#SB6' },
  maisaymeow: { nombre: 'Maisaymeow', riotId: 'Say rosadita#SB6' },
  melojos: { nombre: 'Melojos', riotId: 'HIKKUUU#SB6' },
  piqueoslol: { nombre: 'PiqueosLoL', riotId: 'ORDIOSSS#SB6' },
  piwolol1: { nombre: 'Piwolol1', riotId: 'Piwo#SB6' },
  pocho_roses: { nombre: 'Pocho_Roses', riotId: 'PochoBoom#SB6' },
  stalkerunicorn_: { nombre: 'StalkerUnicorn_', riotId: 'Stalker Unicorn#SB6' },
  only_highvibes: { nombre: 'Only_HighVibes', riotId: 'Vibes#SB6' },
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
