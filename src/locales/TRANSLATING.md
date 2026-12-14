# Translating Pixiful

Pixiful is a small pixel-art editor: a canvas, a few tools, layers, animation frames, a palette, export, and an optional AI tool that draws from a description. Write for pixel artists and game developers, including hobbyists and beginners. Use plain, friendly language and short labels: most text sits on a button, in a tooltip or in a small menu, and many screens are phones. Use sentence case where the language uses it. An accessibility name (`aria-label`, an announcement) must be as clear as a visible label.

`en.json` is the source and the only file edited by hand; the tools write the others (see [Update and review](#update-and-review)). Every other file mirrors its keys. The languages and their ids are the same as PixelDoll's: `de`, `es`, `fr`, `id`, `ja`, `ko`, `pt-BR`, `tr`, `zh-Hans`.

The AI tool's words are a catalog of their own in `ai/` beside this file (`ai/en.json` and its nine mirrors): every group whose name starts with `ai`. The editor fetches it only when the AI tool opens. The standalone app's own words (updates, recovery, saving to a file) are a third, small catalog in `app/locales/`. The same rules apply to all three.

## What stays unchanged

- Product and format names: Pixiful, PixelLab, PixelDoll, OpenAI, Gemini, Aseprite, PNG, GIF, WebP, JPEG, WebGL, WebGPU, `.pixiful`, `.aseprite`.
- Units and symbols: `px`, `ms`, `×`, `%`, `›`, `…` (keep the single ellipsis character where the source has one).
- Shortcuts and key names that arrive in a placeholder. Key names written in a message (`Esc`, `Enter`, `Shift`, `Ctrl`) stay as on an English keyboard, except German, which writes `Strg`, `Umschalt`, `Eingabe`, `Entf` as its keyboards do.
- Anything in `{braces}`: a placeholder. Keep every placeholder of the source, spelled the same; you may move it in the sentence.
- Words the person typed, file names, layer names, and example prompts for the AI tool that are sent to a model as they are (those are marked in the list given to you).

## Terms

Use the same word for the same thing everywhere. PixelDoll hosts this editor, so shared terms match PixelDoll's.

| Concept | es | zh-Hans | pt-BR | ja | de | fr | ko | tr | id |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Layer | capa | 图层 | camada | レイヤー | Ebene | calque | 레이어 | katman | lapisan |
| Frame (of an animation) | fotograma | 帧 | quadro | フレーム | Frame | image | 프레임 | kare | frame |
| Palette | paleta | 调色板 | paleta | パレット | Palette | palette | 팔레트 | palet | palet |
| Sprite sheet | hoja de sprites | 精灵图集 | folha de sprites | スプライトシート | Spritesheet | feuille de sprites | 스프라이트 시트 | sprite sayfası | sprite sheet |
| Canvas | lienzo | 画布 | tela | キャンバス | Leinwand | canevas | 캔버스 | tuval | kanvas |
| Pencil | lápiz | 铅笔 | lápis | 鉛筆 | Stift | crayon | 연필 | kalem | pensil |
| Eraser | borrador | 橡皮擦 | borracha | 消しゴム | Radierer | gomme | 지우개 | silgi | penghapus |
| Fill (the bucket tool) | relleno | 填充 | preenchimento | 塗りつぶし | Füllen | remplissage | 채우기 | doldurma | isi |
| Eyedropper | cuentagotas | 吸管 | conta-gotas | スポイト | Pipette | pipette | 스포이트 | damlalık | pipet |
| Selection | selección | 选区 | seleção | 選択範囲 | Auswahl | sélection | 선택 영역 | seçim | seleksi |
| Undo / Redo | deshacer / rehacer | 撤销 / 重做 | desfazer / refazer | 元に戻す / やり直す | rückgängig / wiederholen | annuler / rétablir | 실행 취소 / 다시 실행 | geri al / yinele | urungkan / ulangi |
| Export | exportar | 导出 | exportar | 書き出し | exportieren | exporter | 내보내기 | dışa aktar | ekspor |
| Onion skin | papel cebolla | 洋葱皮 | papel de cebola | オニオンスキン | Zwiebelhaut | pelure d’oignon | 어니언 스킨 | soğan zarı | onion skin |
| Zen mode | modo zen | 禅模式 | modo zen | 禅モード | Zen-Modus | mode zen | 젠 모드 | zen modu | mode zen |
| Generate (the AI tool) | generar | 生成 | gerar | 生成 | generieren | générer | 생성 | oluştur | buat |
| Prompt (words for the AI) | descripción | 提示词 | descrição | プロンプト | Beschreibung | description | 프롬프트 | açıklama | deskripsi |
| API key | clave de API | API 密钥 | chave de API | API キー | API-Schlüssel | clé API | API 키 | API anahtarı | kunci API |
| Draft / recovery copy | borrador / copia de recuperación | 草稿 / 恢复副本 | rascunho / cópia de recuperação | 下書き / 復元用コピー | Entwurf / Wiederherstellungskopie | brouillon / copie de récupération | 초안 / 복구용 사본 | taslak / kurtarma kopyası | draf / salinan pemulihan |

## Language and formatting rules

- Address the person consistently: Spanish `tú`, Brazilian Portuguese `você`, German `du`, French `vous`, Turkish polite imperatives, Indonesian `Anda`, Japanese です/ます, Korean 해요체. Simplified Chinese generally omits the subject where it is clear.
- Buttons and menu rows are actions: use the form your language uses on buttons (German and French infinitive, Spanish and Portuguese infinitive, Japanese noun or dictionary form as on the platform, Korean noun form such as 내보내기).
- Keep placeholders intact, and do not attach a Korean particle or a Turkish suffix to an unknown value: rewrite the sentence instead (`{name}을(를)` is not acceptable; put the value after a colon or use a neutral construction).
- Counts are plural groups with `one` and `other` in English, Spanish, Brazilian Portuguese, German, French and Turkish, and only `other` in Simplified Chinese, Japanese, Korean and Indonesian. Every form keeps the number placeholder (`{count}` or `{n}`). Use counters in Japanese and Chinese where natural (`{count}枚`, `{count} 个`).
- French: a narrow no-break space (U+202F) before `; ! ?` and inside « », a no-break space (U+00A0) before `:`. Chinese and Japanese: full-width punctuation, no spaces between words, and a half-width space between Latin words or numbers and CJK text only where the source style in this file already does.
- Quotation marks follow the language: „…“ in German, « … » in French, 「…」 in Japanese, “…” elsewhere.
- Tooltips are stored as three parts joined in code (name, shortcut, one line): each part is its own message and must read well alone.
- A sentence that names a menu path uses the translated names of those menus exactly as they appear in this catalog.
- Never translate a key name, and never add or remove keys.

## Update and review

Reuse an existing key only when the meaning, grammatical role, placeholders and plural behavior are the same. Keep separate keys for different meanings, compact variants and accessibility names that need different wording, even if the English strings match.

From the repository root, `npx whisper-i18n todo` lists what every language needs in all three catalogs; translate it into one file outside the locale folders and run `npx whisper-i18n apply <file>`, which sends each key to its own catalog. The steps are in `node_modules/whisper-i18n/skills/whisper-translate/SKILL.md`. Then run `npm run check:locales` and check every plural form and placeholder. A second reader who did not write the translation checks every key against its English source and its place in the interface; a third settles disagreements. Check long labels and live language switching in the browser rather than shortening a message at the expense of its meaning.
