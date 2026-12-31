# अंक से ख़बरें निकालें

1. **अंक अपलोड** में तारीखें और कुल पन्ने भरें। PDF अकेले दे सकते हैं। Quark की मूल फ़ाइल रखनी हो तो QXP या QXD भी साथ चुनें।
2. QuarkXPress में **File > Export > Layout as PDF** खोलें। सभी पन्ने छपाई के क्रम में अलग-अलग पन्नों के रूप में दें। ऐसा यूनिकोड पाठ रखें जिसे चुना जा सके। फ़ॉन्ट की अनुमति हो तो उसे PDF में शामिल करें। साफ़ तस्वीरें और एक जैसी अनुच्छेद शैलियाँ रखें। Articles पैलेट उपलब्ध हो तो उसमें पढ़ने का क्रम दें।
   Quark में फ़ॉन्ट या जुड़ी हुई तस्वीर गायब हो तो पहले उसे वहीं ठीक करें। जिस Quark संस्करण में प्रोजेक्ट खुलता है, उसी से PDF बनाएँ।
3. Quark फ़ाइल पहले जमा की है तो उसी अंक पर PDF डालें। रुके हुए अपलोड के लिए वही फ़ाइल चुनें। Quark की सीमा 1.5 GB है। PDF और ZIP की सीमा 500 MB है।
4. पासवर्ड लगी PDF दोबारा बिना पासवर्ड के एक्सपोर्ट करें। फ़ाइल खराब हो तो नया एक्सपोर्ट दें। पन्नों की संख्या अलग हो तो सभी पन्ने जाँचें। छपे क्रमांक और PDF के क्रम अलग हों तो **छपे पृष्ठ क्रमांक बदलें** खोलें।
5. प्रूफ़ डेस्क में फ़ोटो, नाम, संख्या और जुड़े हुए पन्ने देखें। जिस हिस्से का पाठ पढ़ा नहीं गया है, उसका निशान मूल पन्ने पर देखें। छूटी हुई ख़बर सीधे उस पन्ने से जोड़ें। वही ख़बर किसी और अंक में है तो उसकी मौजूदा ख़बर आईडी से पन्ने जोड़ें।
6. सत्यापित ख़बरों के ड्राफ़्ट बनाएँ। मुखपृष्ठ और PDF देखकर अंक को मंज़ूरी दें। प्रकाशन अलग से करें।

## Print bundle format

Use one PDF and one manifest named with a `.json` or `.csv` extension. Optional assets may use JPEG, PNG, WebP or TIFF. Each `assetIds` value is its relative ZIP entry path. A `textPath` points to an optional UTF-8 TXT entry. CSV uses the same field names as JSON, with `|` between page labels or asset paths. The manifest is corroborating evidence only. Its text, byline, caption and frame order do not replace the extracted copy. The upload screen links to the [sample manifest](../frontend/public/sample-print-manifest.json).

The worker checks path components, entry types, image signatures and expanded sizes. The limits are 400 entries, 200× per entry, 768 MiB expanded per bundle, 500 MiB per PDF, 50 MiB per image and 5 MiB per text or manifest. The standalone validator displays Hindi manifest errors by row.

```sh
cd worker
python -m azt_worker validate-bundle path/to/bundle.zip
```

## Local worker operation

Set `WORKER_CLAMD_SOCKET` to the path of a mounted clamd Unix socket. Configure clamd's `StreamMaxLength` and scan limits to match the source sizes you accept. Without a socket, the recorded result is `NOT_SCANNED`. With `WORKER_REQUIRE_SCAN=true`, an unavailable scan rejects the source. A configured scanner returning an error or detecting malware also rejects it. No scan result or storage path is exposed publicly.

Each worker claims one job at a time, with up to two page OCR tasks in parallel. Rendering has a pixel cap, Tesseract has its own timeout, and the worker process has job deadlines of 60 minutes for preparation and 15 minutes for page or assembly work. The existing worker container memory limit also applies. A terminated worker leaves its lease to expire. Completed import pages and prepared previews remain available, and OCR uses the source hash and tool versions for cache reuse.

Native text is checked against a rendered sample for each font resource and script combination on a page. Regions with a questionable layer, a different font resource, outlines or scanned text receive their own OCR. Text kept after sampling retains the sample-based warning and has no per-region OCR score.

## Evaluating extraction

```sh
cd worker
python -m azt_worker layout path/to/paper.pdf --cache path/to/cache > result.json
python -m azt_worker evaluate path/to/labels.json result.json
```

Labels must specify `synthetic` as true or false. Each story has an `id`, one or more `regions`, and optional `text`, `names`, `numbers` and `photos`. The top-level `ads` array marks ad regions. Each region is `{"page": 1, "bbox": [0.1, 0.2, 0.5, 0.6]}` using normalized PDF page view coordinates. Label separate regions for each continuation and each story's pairing, including any shared photo. Hindi character error rate compares Devanagari characters after NFC normalization. Reports include counts and denominators, with examples of failures. Keep real PDFs, labels and output outside the repository. Synthetic fixtures provide regression coverage only.
