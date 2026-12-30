/** The view's own few words. What things are called comes from the model, in whichever language that is written. */
const EN = {
  all: 'Everything',
  waiting: 'Waiting for the map…',
  cancelled: 'The map was not asked for after all.',
  failed: 'The map could not be read:',
  demo: 'demo',
  demoNote: 'Simulated: nothing real is connected',
  stale: 'not updating',
  still: 'as of',
  find: 'Find a thing',
  shown: 'Show',
  alerts: 'Open alerts',
  full: 'Full screen',
  small: 'Back to the conversation',
  close: 'Close',
  silent: 'Nothing reported yet',
  above: 'on other storeys',
  more: 'more not drawn; choose one place to see more',
  map: 'Map',
}
export type Words = typeof EN
const ZH: Words = {
  all: '全部',
  waiting: '正在等待地图…',
  cancelled: '地图请求已取消。',
  failed: '无法读取地图：',
  demo: '演示',
  demoNote: '模拟数据，没有连接任何真实系统',
  stale: '已停止更新',
  still: '截至',
  find: '查找',
  shown: '显示范围',
  alerts: '未解除的告警',
  full: '全屏',
  small: '回到对话',
  close: '关闭',
  silent: '尚无上报',
  above: '个在其他楼层',
  more: '个未画出，选择单个地点可看到更多',
  map: '地图',
}
const IT: Words = {
  all: 'Tutto',
  waiting: 'In attesa della mappa…',
  cancelled: 'La richiesta della mappa è stata annullata.',
  failed: 'Impossibile leggere la mappa:',
  demo: 'demo',
  demoNote: 'Dati simulati: nessun sistema reale è collegato',
  stale: 'non si aggiorna',
  still: 'alle',
  find: 'Cerca',
  shown: 'Mostra',
  alerts: 'Avvisi aperti',
  full: 'Schermo intero',
  small: 'Torna alla conversazione',
  close: 'Chiudi',
  silent: 'Ancora nessun dato',
  above: 'su altri piani',
  more: 'non disegnati; scegli un solo luogo per vederne di più',
  map: 'Mappa',
}
const WORDS: Readonly<Record<string, Words>> = { en: EN, zh: ZH, it: IT }
/** The language a client writes in, of those the view has. */
export const languageFor = (locale = navigator.language) => {
  const code = locale.toLowerCase().split('-')[0]
  return Object.hasOwn(WORDS, code) ? code : 'en'
}
export const wordsFor = (locale?: string): Words => WORDS[languageFor(locale)]
