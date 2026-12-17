import { fetchMagapokeFeed, parseMagapokeTitleId, SITES } from '../manga/feeds.js';
import { primeWatch, runMangaCheck } from '../manga/check.js';
import { addWatch, listWatches, removeWatch } from '../manga/store.js';

export const MANGA_USAGE =
  '作品 追加 作品名  -> ジャンプ+/うぇぶりの作品を登録(作品名の一部でOK)\n' +
  '作品 追加 マガポケの作品URL(またはID)  -> マガポケの作品を登録\n' +
  '作品 一覧  -> 登録中の作品\n' +
  '作品 削除 番号  -> 登録を削除\n' +
  '作品 確認  -> 今すぐ新着を確認\n' +
  '※毎朝9時に新着を確認して通知します。';

/** "作品 ..." command. `arg` is the text after the bot name; returns the reply text. */
export async function doManga(arg, sname) {
  const [, sub = '', rest = ''] = arg.trim().match(/^作品\s*(\S*)\s*([\s\S]*)$/) ?? [];
  const param = rest.trim();

  if (sub === '追加' && param) {
    const titleId = parseMagapokeTitleId(param);
    if (titleId) {
      let series;
      try {
        ({ series } = await fetchMagapokeFeed(titleId));
      } catch {
        return `マガポケの作品(ID ${titleId})が見つかりませんでした。作品ページのURLを確認してください。`;
      }
      const watch = { kind: 'magapoke', key: titleId, label: `${series}(マガポケ)` };
      if (!addWatch(sname, watch.kind, watch.key, watch.label)) return `登録済みです: ${watch.label}`;
      await primeWatch(sname, watch);
      return `登録しました: ${watch.label}\n今後の新しい話を通知します。`;
    }

    const watch = { kind: 'keyword', key: param, label: `${param}(${SITES.jump.label}/${SITES.webry.label})` };
    if (!addWatch(sname, watch.kind, watch.key, watch.label)) return `登録済みです: ${watch.label}`;
    const found = await primeWatch(sname, watch);
    const names = [...new Set(found.map((e) => e.series))];
    const hint = names.length
      ? `現在の更新に含まれる作品: ${names.join('、')}`
      : '※最近の更新一覧にはこの作品名が見つかりませんでした。作品名の一部が違っていないか確認してください(更新がない間は一致を確認できません)。';
    return `登録しました: ${watch.label}\n今後の新しい話を通知します。\n${hint}`;
  }

  if (sub === '一覧') {
    const list = listWatches(sname);
    if (list.length === 0) return '登録中の作品はありません。\n' + MANGA_USAGE;
    return '登録中の作品:\n' + list.map((w, i) => `${i + 1}. ${w.label}`).join('\n');
  }

  if (sub === '削除' && /^\d+$/.test(param)) {
    const target = listWatches(sname)[Number(param) - 1];
    if (!target) return `${param} 番は登録にありません。「作品 一覧」で番号を確認してください。`;
    removeWatch(sname, target.id);
    return `削除しました: ${target.label}`;
  }

  if (sub === '確認') {
    const count = await runMangaCheck(sname);
    return count > 0 ? undefined : '新着はありませんでした。';
  }

  return MANGA_USAGE;
}
