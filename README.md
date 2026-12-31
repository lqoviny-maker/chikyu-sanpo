# ちきゅうさんぽ

世界と日本の地理を片手で学べる地図アプリ(ビルド不要の静的サイト)。

**遊ぶ: https://lqoviny-maker.github.io/chikyu-sanpo/**

- 動かす: このフォルダで `python3 -m http.server 8000` → http://localhost:8000/
- 文章を直す: `src-data/*.txt`(`|` 区切り)を編集 → `node tools/build.cjs <生データ> <node_modules>` で `data/*.json` を作り直す
  - 生データ: Natural Earth の GeoJSON(ne_10m_admin_0_countries_jpn、ne_10m_populated_places、ne_50m_rivers_lake_centerlines、ne_50m_lakes、ne_50m_geography_marine_polys、ne_50m_geography_regions_polys)と dataofjapan/land の japan.geojson(japan.json として保存)
  - node_modules: mapshaper、world-countries
- 国旗: `tools/flags.cjs`(flag-icons)、写真: `tools/photos.py`(Wikimedia Commons)

国境は Natural Earth の日本版(日本政府の立場)。人口は Natural Earth の2019年ごろの推計。写真の作者と利用条件は `src-data/credits.json` とアプリの各ページに記載。

## 今日の国・暗記・イラスト

- **今日の国**: 197か国を並べかえた順に、新しい日に開くたび1つ進む。一周するまで重複しない。文章は `src-data/feature1〜4.txt`(`ID|見出し|読みもの|食べもの|文化と人|日本とのつながり|あいさつ|場所の覚え方`)。
- **暗記**: メルカトル図法。9地域から選び、「確認」で国旗と場所を見て、「GO」で出題(赤い国を国旗から選ぶ、または地図をタップ)。国ごとの正解率を記録し、復習は1、2、4、8、16日後。地域は `app.js` の `REGIONS`、小さな国へ寄るときの範囲は `GROUPS`。
- **記録の保存**: この端末の localStorage。claude.ai で開いたときは、本人だけが読める保存場所(`db` の `data/users/<id>/sanpo`)にも写し、端末間でそろえる。
- **イラスト**: 写真のない76か所は、`tools/art/` のコードで描いたもの。`node tools/art.cjs <出力先>` で描き、`python3 tools/art.py <出力先>` で `img/sites` に入れたあと、`tools/build.cjs` を実行する。写真を追加した名所は写真が優先される。
- **アイコン**: `python3 tools/icon.py` で `icons/` に書き出すドット絵。ホーム画面に追加したときの名前や色は `manifest.json`。
- 平面の地図はメルカトル図法。

## パソコンで使う

幅760px以上の画面では、左に情報、右に地図が並びます。マウスを重ねると名前が出て、ホイールで拡大できます。
キーボードでは `1`〜`6` でメニュー、`/` で検索、矢印と `+` `-` で地図、`Esc` でもどる。暗記は `Enter` ではじめる/つぎへ、`1`〜`8` で国旗、`0` でわからない。画面右下の `?` でも確認できます。

`app.js` と `style.css` を変えたら、`index.html` の `?v=` の番号を上げてください(古いファイルが残るのを防ぐため)。

## 出典とライセンス

地図、国旗、写真の出典とライセンスは [CREDITS.md](CREDITS.md)、ライブラリのライセンス文は [vendor/LICENSES.txt](vendor/LICENSES.txt)。

国の説明や特集文の多くは出典と照合していません。誤りが含まれる可能性があります。
