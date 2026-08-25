/**
 * CloseTab 后台 service worker。
 *
 * 职责：向 Chrome 标签栏右键菜单注册「关闭左侧全部标签」，补齐 Chrome 原生缺失的能力
 *（原生已有「关闭」和「关闭右侧标签页」，唯独没有关闭左侧）。
 *
 * 依赖 Chrome 150+ 才支持的 contextMenus "tab" context，旧版本菜单不会出现。
 */

// 菜单项 ID：既用于创建菜单，也用于点击事件的分发
const MENU_CLOSE_LEFT = 'close-left'; // 关闭右键目标标签左侧的全部标签

// 菜单标题。Chrome 的右键菜单项不支持自定义图标，方向指示只能用 Unicode 箭头写进标题
const MENU_TITLE = '← 关闭左侧全部标签';

/**
 * 安装 / 更新扩展时重建右键菜单。
 *
 * 这里刻意只注册**一个**菜单项：Chrome 规定同一扩展只要有超过 1 个可见的一级菜单项，
 * 就会强制折叠进以扩展名命名的二级菜单，且无 API 可关闭该行为。保持单项才能留在一级菜单，
 * 与原生的「关闭右侧标签页」并排。
 *
 * 另外 MV3 的 service worker 随时会被回收再唤醒，而菜单项由浏览器持久化保存，
 * 因此只能在 onInstalled 里注册一次；若写在顶层，每次唤醒都会因 id 重复而报错。
 * 先 removeAll 是为了让改动标题后的重新加载不会残留旧菜单项。
 */
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_CLOSE_LEFT,
      title: MENU_TITLE,
      contexts: ['tab'], // 只挂在标签栏右键菜单上，不污染网页右键菜单
    });
  });
});

/**
 * 计算右键目标标签左侧需要关闭的标签 id 列表。
 *
 * 以右键点中的标签为基准点，按 index 大小比较而非依赖 tabs.query 的返回顺序（该 API 不保证有序）。
 * 排除固定标签：固定标签恒排在最左侧，若不排除会被整批清空，与 Chrome 原生
 *「关闭右侧标签页」保留固定标签的行为不一致。
 *
 * @param {chrome.tabs.Tab} tab 右键点中的标签，作为左右方向的基准
 * @returns {Promise<number[]>} 待关闭的标签 id 列表，目标已在最左端时为空数组
 */
async function collectLeftTabIds(tab) {
  const tabsInWindow = await chrome.tabs.query({ windowId: tab.windowId });

  return tabsInWindow
    .filter((candidate) => candidate.index < tab.index)
    .filter((candidate) => !candidate.pinned)
    .map((candidate) => candidate.id);
}

/**
 * 处理右键菜单点击：解析出左侧标签并关闭。
 *
 * @param {chrome.contextMenus.OnClickData} info 点击信息，此处只用到 menuItemId
 * @param {chrome.tabs.Tab | undefined} tab 右键点中的标签；非标签栏触发时可能缺失
 * @returns {Promise<void>}
 */
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_CLOSE_LEFT || !tab) {
    return;
  }

  const targetIds = await collectLeftTabIds(tab);
  if (targetIds.length === 0) {
    return; // 已经在最左端，没有可关的标签
  }

  await chrome.tabs.remove(targetIds);
});
