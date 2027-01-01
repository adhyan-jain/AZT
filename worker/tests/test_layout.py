"""Layout and continuation rules on hand-built pages with invented content."""

from azt_worker.imports import join_pages
from azt_worker.layout import Graphics, Unit, _trailing_head, analyse_page, banners

W, H = 600, 900
BLACK, RED = "#241f1f", "#cc0000"
SENTENCE = "नगर में सफाई का काम पूरा हुआ और लोगों ने राहत की बात कही।"
PHONE = "संपर्क करें 9000000000"
MAIL = "shop@example.invalid"


def region(x, y, texts, *, size=11, color=BLACK, width=270, source="text", font=None):
    lines = [{"bbox": [x / W, (y + i * size * 1.2) / H, (x + width) / W, (y + i * size * 1.2 + size) / H],
              "text": t, "size_pt": size, "color": color, "font": font} for i, t in enumerate(texts)]
    return {"method": "converted", "confidence": 0.9, "angle": 0, "source": source, "lines": lines}


def analyse(*regions, number=2, rules=(), boxes=(), pictures=(), warnings=()):
    result = {"page": number, "geometry": {"width_pt": W, "height_pt": H}, "regions": list(regions),
              "warnings": list(warnings)}
    wide = [(20, 580, 40)]  # the line under the running head
    return analyse_page(result, Graphics(wide + list(rules), [], list(boxes), list(pictures)))["items"]


def story(x, y, title, *, byline="रमेश कुमार", width=270):
    return [region(x, y, [title], size=28, width=width), region(x, y + 40, [byline], size=11, color=RED, width=70),
            region(x, y + 60, [SENTENCE] * 5, width=width)]


def texts(items):
    return "\n".join(b["text"] for i in items for b in i["blocks"])


def only(items, **want):
    found = [i for i in items if all(i[k] == v for k, v in want.items())]
    assert len(found) == 1, [(i["kind"], i["excluded"], i["title"]) for i in items]
    return found[0]


def test_inset_photo_beside_headline_and_above_body():
    items = analyse(
        region(34, 105, ["नया बाजार आज खुला"], size=25, width=200),
        region(34, 213, [SENTENCE] * 6, size=10, width=228),
        pictures=[(225, 105, 295, 189)],
    )
    [story] = items
    assert story["kind"] == "STORY"
    assert [b["role"] for b in story["blocks"]].count("IMAGE") == 1


def test_large_heading_joins_a_grid_when_only_the_heading_has_long_text():
    heading = "नगर की ओर से हार्दिक शुभकामना"
    pictures = [(x, y, x + 70, y + 84) for y in range(140, 800, 112) for x in range(40, 500, 105)]
    labels = [region(x + 4, y + 91, ["अमर कुमार"], width=50) for x, y, *_ in pictures]
    [cards] = analyse(region(45, 84, [heading], size=27, width=330), *labels, pictures=pictures)
    assert cards["kind"] == "UNCERTAIN" and cards["title"] == heading
    assert "CARD_GRID" in {f["code"] for f in cards["flags"]}
    assert [b["role"] for b in cards["blocks"]].count("IMAGE") == 30


def test_two_columns_and_a_story_below_a_rule():
    items = analyse(region(30, 15, ["दैनिक समाचार"], width=100), *story(30, 60, "पानी की नई लाइन"),
                    *story(310, 60, "बाग में आम के पेड"), *story(30, 420, "नगर में नया बाजार", width=550),
                    rules=[(20, 580, 400)])
    assert only(items, excluded="FOLIO")["blocks"][0]["text"] == "दैनिक समाचार"
    stories = [i for i in items if i["kind"] == "STORY"]
    assert [s["title"] for s in stories] == ["पानी की नई लाइन", "बाग में आम के पेड", "नगर में नया बाजार"]
    for s in stories:
        assert s["byline"] == "रमेश कुमार"
        assert [b["role"] for b in s["blocks"]] == ["HEADLINE", "BYLINE", "BODY"]
    # Nothing vanishes and nothing appears twice.
    assert texts(items).count("पानी की नई लाइन") == 1 and texts(items).count(SENTENCE) == 15


def test_boxed_advert_is_not_a_story():
    items = analyse(*story(30, 60, "पानी की नई लाइन", width=550),
                    region(60, 520, ["नया बाजार"], size=30, width=400),
                    region(60, 570, [PHONE, MAIL], size=14, width=400), boxes=[(40, 500, 560, 700)])
    assert only(items, kind="STORY")["title"] == "पानी की नई लाइन"
    ad = only(items, kind="AD")
    assert "नया बाजार" in texts([ad]) and PHONE in texts([ad])


def test_prose_with_a_phone_number_and_no_byline_is_uncertain():
    items = analyse(region(30, 60, ["पानी की नई लाइन"], size=28), region(30, 100, [SENTENCE] * 5 + [PHONE]))
    assert [i["kind"] for i in items] == ["UNCERTAIN"]


def test_advertisement_page_has_no_stories():
    items = analyse(region(250, 15, ["विज्ञापन"], width=60), *story(30, 60, "पानी की नई लाइन"))
    assert {i["kind"] for i in items if not i["excluded"]} == {"AD"}


def test_lettering_on_a_picture_stays_with_the_picture():
    banner = region(60, 130, ["हार्दिक शुभकामना बैनर"], size=30, source="image")
    items = analyse(*story(30, 40, "पानी की नई लाइन")[:1], banner, region(30, 340, [SENTENCE] * 5),
                    pictures=[(30, 90, 300, 320)])
    only_story = only(items, kind="STORY")
    assert only_story["title"] == "पानी की नई लाइन"
    [image] = [b for b in only_story["blocks"] if b["role"] == "IMAGE"]
    assert image["text"] == "हार्दिक शुभकामना बैनर" and len(items) == 1


def test_a_picture_that_is_an_advert():
    lettering = region(60, 560, [PHONE, MAIL], size=20, source="image")
    items = analyse(*story(30, 60, "पानी की नई लाइन", width=550), lettering, pictures=[(40, 500, 560, 700)])
    assert only(items, kind="AD")["blocks"][0]["role"] == "IMAGE"
    assert only(items, kind="STORY")["title"] == "पानी की नई लाइन"


def test_a_scanned_page_is_read_as_text():
    regions = [r | {"source": "image", "method": "ocr"} for r in story(30, 60, "पानी की नई लाइन", width=550)]
    items = analyse(*regions, pictures=[(0, 0, W, H)], warnings=[{"code": "NO_NATIVE_TEXT"}])
    assert only(items, kind="STORY")["title"] == "पानी की नई लाइन"


def test_one_caption_line_under_two_pictures():
    items = analyse(region(30, 60, ["पानी की नई लाइन"], size=28, width=550), region(30, 300, ["अमर और कमल"], width=520),
                    region(30, 370, [SENTENCE] * 5, width=550), pictures=[(30, 100, 280, 295), (310, 100, 580, 295)])
    [found] = items
    assert [b["role"] for b in found["blocks"]] == ["HEADLINE", "IMAGE", "IMAGE", "CAPTION", "BODY"]


def pages(first_extra=(), second_extra=(), second_page=7):
    first = analyse(*story(30, 60, "पानी की नई लाइन"), region(30, 200, [*first_extra], width=270), number=2)
    second = analyse(region(30, 60, ["पानी की लाइन का काम"], size=28), region(30, 100, [*second_extra]),
                     region(30, 130, [SENTENCE] * 5), number=second_page)
    return join_pages([{"page": second_page, "items": second}, {"page": 2, "items": first}])


def test_a_continued_story_is_joined():
    [joined] = pages(["शेष पृष्ठ 7 पर"], ["पृष्ठ 2 से आगे"])
    assert joined["page"] == 2 and {b["page"] for b in joined["blocks"]} == {2, 7}
    assert [b["role"] for b in joined["blocks"]].count("HEADLINE") == 1 and joined["flags"] == []


def test_a_join_on_the_title_alone_is_flagged():
    [joined] = pages(["शेष पृष्ठ ७ पर"])
    assert [f["code"] for f in joined["flags"]] == ["CONTINUATION_DOUBTFUL"] and joined["confidence"] <= 0.5


def test_a_continuation_that_is_not_there_is_flagged():
    first, second = pages(["शेष पृष्ठ 9 पर"])
    assert [f["code"] for f in first["flags"]] == ["CONTINUATION_UNMATCHED"]
    assert second["flags"] == []


def test_a_line_repeated_on_many_pages_is_furniture():
    layouts = [{"page": n, "items": analyse(region(30, 60, ["सबकी आवाज"], width=90), number=n)} for n in range(1, 6)]
    assert {i["excluded"] for i in join_pages(layouts)} == {"FOLIO"}


def test_a_coloured_subheading_between_paragraphs_is_not_a_byline():
    items = analyse(region(30, 60, ["पानी की नई लाइन"], size=28), region(30, 100, [SENTENCE] * 5),
                    region(30, 180, ["दूसरा भाग"], size=11, color=RED, width=70), region(30, 200, [SENTENCE] * 5))
    assert [(i["kind"], i["byline"]) for i in items] == [("STORY", None)]


def test_a_column_beside_a_storys_photo_joins_it():
    photo = (30, 100, 300, 300)
    items = analyse(region(30, 60, ["पानी की नई लाइन"], size=28, width=270),
                    region(312, 110, [SENTENCE] * 5, width=260), pictures=[photo])
    assert [(i["kind"], [b["role"] for b in i["blocks"]]) for i in items] == [("STORY", ["HEADLINE", "IMAGE", "BODY"])]
    assert [f["code"] for f in items[0]["flags"]] == ["ASSIGNED_BY_NEIGHBOUR"]


def test_a_page_where_nothing_was_read_is_still_listed():
    items = analyse(region(30, 10, ["ऑल जोन टाइम्स"]))
    left = only(items, excluded=None)
    assert [f["code"] for f in left["flags"]] == ["NOTHING_READ"]
    assert left["kind"] == "UNCERTAIN"


BANNER = "नगर की सेवा में हमारे बारह सुनहरे साल"


def bannered(number, *, skip=frozenset()):
    result = {"page": number, "geometry": {"width_pt": W, "height_pt": H}, "warnings": [], "regions": [
        region(30, 60, [BANNER], size=30, width=550), *story(30, 120, f"पानी की नई लाइन {number}")]}
    wide = Graphics([(20, 580, 40)], [], [], [])
    return analyse_page(result, wide, skip)


def test_a_headline_on_three_pages_is_the_issues_banner():
    found = banners([bannered(n) for n in (2, 3, 4)])
    items = bannered(2, skip=found)["items"]
    assert only(items, excluded="BANNER")["blocks"][0]["text"] == BANNER
    assert only(items, kind="STORY")["title"] == "पानी की नई लाइन 2"


def test_a_headline_on_two_pages_is_a_continued_story_not_a_banner():
    assert banners([bannered(n) for n in (2, 3)]) == set()



def test_a_headline_does_not_reach_past_another_storys_box():
    items = analyse(region(30, 60, ["नगर की बड़ी सभा"], size=40),
                    *story(30, 160, "पानी की नई लाइन"),
                    region(30, 400, ["बाग में आम के पेड"], size=24), region(30, 440, [SENTENCE] * 5),
                    boxes=[(20, 150, 320, 320)])
    assert [i["title"] for i in items if i["kind"] == "STORY"] == ["पानी की नई लाइन", "बाग में आम के पेड"]
    assert only(items, title="नगर की बड़ी सभा")["blocks"][0]["text"] == "नगर की बड़ी सभा"
    assert [b["role"] for b in only(items, title="बाग में आम के पेड")["blocks"]] == ["HEADLINE", "BODY"]


def test_wide_headline_collects_a_photo_wall_and_two_columns():
    photos = [(30 + i * 109, 140 + row * 100, 126 + i * 109, 228 + row * 100)
              for row in range(3) for i in range(5)]
    items = analyse(region(65, 95, ["नगर में नया बाजार और पानी की नई लाइन"], size=29, width=385),
                    region(30, 460, [SENTENCE] * 5, width=245),
                    region(303, 460, [SENTENCE] * 5, width=245), pictures=photos)
    [lead] = items
    assert lead["kind"] == "STORY"
    assert sum(b["role"] == "IMAGE" for b in lead["blocks"]) == 15
    assert sum(b["role"] == "BODY" for b in lead["blocks"]) == 2


def test_grouped_cards_keep_their_own_text_without_becoming_stories():
    photos = [(30 + i * 125, 140 + row * 139, 108 + i * 125, 215 + row * 139)
              for row in range(2) for i in range(4)]
    names = [region(x + 5, bottom + 4, ["अमर कुमार"], width=60) for x, _, _, bottom in photos]
    sayings = [region(x + 5, bottom + 19, ["सदा याद"], width=54) for x, _, _, bottom in photos]
    frames = [(x - 4, y - 4, right + 4, bottom + 37) for x, y, right, bottom in photos]
    items = analyse(region(40, 89, ["जन्मदिन की हार्दिक बधाई"], size=27, width=360),
                    *names, *sayings, pictures=photos, boxes=frames)
    [cards] = items
    assert cards["kind"] == "UNCERTAIN"
    assert [f["code"] for f in cards["flags"]] == ["CARD_GRID"]
    assert texts(items).count("सदा याद") == len(photos)


def test_paid_content_with_a_full_body_is_still_an_ad():
    items = analyse(*story(31, 62, "सशुल्क सामग्री", width=260), *story(309, 62, "पानी की नई लाइन", width=259))
    assert only(items, kind="STORY")["title"] == "पानी की नई लाइन"
    assert {f["code"] for f in only(items, kind="AD")["flags"]} == {"PAID_CONTENT"}


def test_section_banner_varies_by_page_and_is_kept_out_of_copy():
    for number, header in enumerate(("जैन समाज २०२७", "वेस्ट दिल्ली", "विविध", "नगर की आवाज़"), 3):
        known = number % 2 == 1
        result = {"page": number, "geometry": {"width_pt": W, "height_pt": H}, "regions": [
            region(195, 43 if known else 12, [header], size=20, width=210),
            *story(60, 102, "नई सड़क का उद्घाटन", width=450),
        ]}
        layout = analyse_page(result, Graphics([(20, 580, 39)], [], [], []))
        assert layout["section_header"] == header
        assert header not in texts([only(layout["items"], kind="STORY")])


def test_a_topic_name_used_as_a_story_headline_is_not_a_section():
    items = analyse(*story(30, 65, "जैन समाज"))
    assert only(items, kind="STORY")["title"] == "जैन समाज"


def test_only_implausible_headlines_receive_the_decoding_flag():
    bad = ["नxगर में नई सड़क", "नगर d में नई सड़क", "नगर (नई सड़क", "नगर [नई सड़क)", "। नगर में नई सड़क",
           "नगर में।नई सड़क", "नगर में िनई सड़क", "नगर में नािई सड़क"]
    good = ["नगर में AI केंद्र खुला", "नगर में (नए) मेले की शुरुआत", "नगर के लिए नई सड़क।"]
    for title in bad + good:
        item = only(analyse(*story(30, 60, title)), kind="STORY")
        assert ("DOUBTFUL_HEADLINE" in {flag["code"] for flag in item["flags"]}) == (title in bad), title


def test_unreadable_font_is_quarantined_when_the_headline_falls_back_to_latin():
    head, *copy = story(30, 60, "fd uegr adk")
    head["warnings"] = ["UNVALIDATED_FONT"]
    item = only(analyse(head, *copy), kind="STORY")
    assert [f["code"] for f in item["flags"]] == ["DOUBTFUL_HEADLINE"]


def test_a_styled_trailing_line_is_saved_for_review_apart_from_the_story():
    for size, font, color in [(13, "Body", BLACK), (11, "Display", BLACK), (25, "Display", BLACK), (11, "Body", RED)]:
        title = "नये पुस्तकालय की तैयारी"
        items = analyse(region(30, 60, ["पेड़ लगाए गए"], size=26),
                        region(30, 105, [SENTENCE] * 5, font="Body"),
                        region(30, 182, [title], size=size, font=font, color=color))
        assert title not in texts([only(items, kind="STORY")])
        assert only(items, title=title)["blocks"][0]["role"] == "HEADLINE"


def test_caption_is_split_from_prose_in_the_same_region():
    caption = "चित्र: पौधे के साथ सभा के सदस्य"
    mixed = region(32, 212, [caption, *([SENTENCE] * 5)])
    [item] = analyse(region(30, 60, ["नगर में वृक्षारोपण"], size=27), mixed, pictures=[(31, 100, 301, 210)])
    assert [b["text"] for b in item["blocks"] if b["role"] == "CAPTION"] == [caption]
    assert caption not in "\n".join(b["text"] for b in item["blocks"] if b["role"] == "BODY")
    assert texts([item]).count(SENTENCE) == 5


def test_prose_set_under_a_photo_remains_body_text():
    [item] = analyse(region(30, 60, ["नगर में वृक्षारोपण"], size=27),
                     region(31, 212, [SENTENCE] * 5), pictures=[(31, 100, 301, 210)])
    assert [b["role"] for b in item["blocks"]] == ["HEADLINE", "IMAGE", "BODY"]
    assert texts([item]).count(SENTENCE) == 5


def test_drop_cap_joins_first_word_and_keeps_both_source_spans():
    drop = region(30, 106, ["स्व"], size=30, width=28, font="Display")
    paragraph = region(61, 108, ["च्छता अभियान में सभी ने हिस्सा लिया।", *([SENTENCE] * 4)], width=239)
    [item] = analyse(region(30, 60, ["नगर में सफाई अभियान"], size=26), paragraph, drop)
    [body] = [b for b in item["blocks"] if b["role"] == "BODY"]
    assert body["text"].startswith("स्वच्छता अभियान")
    assert [line["rawText"] for line in body["provenance"]["lines"][:2]] == ["स्व", paragraph["lines"][0]["text"]]


def test_list_continues_in_a_shorter_adjacent_column_and_flags_a_dangling_item():
    for tail, incomplete in [("४. पुस्तकालय खुला रहेगा", False), ("४. पुस्तकालय और", True), ("४.", True),
                             ("४. पुस्तकालय (समय सुबह", True)]:
        left = region(32, 225, [SENTENCE, SENTENCE, "१. पानी की व्यवस्था", "२. कागज़ और रंग"], width=264)
        right = region(313, 158, ["३. स्वागत के लिए समिति", tail], width=245)
        items = analyse(region(31, 130, ["मेले की तैयारी"], width=264, size=28), left, right)
        item = only(items, kind="STORY")
        body = "\n".join(b["text"] for b in item["blocks"] if b["role"] == "BODY")
        assert body.index("२.") < body.index("३.") < body.index(tail)
        assert ("BODY_INCOMPLETE" in {flag["code"] for flag in item["flags"]}) == incomplete


def test_a_sentence_can_finish_in_the_next_column_or_be_held():
    for end, incomplete in [("अगले सप्ताह फिर मिलने की बात कही।", False), ("अगले सप्ताह फिर मिलने के लिए", True)]:
        left = region(30, 125, [SENTENCE] * 4 + ["इसके बाद सभापति ने सभी से"], width=268)
        right = region(311, 80, [end], width=230)
        item = only(analyse(region(30, 85, ["नगर की सभा"], width=268, size=26), left, right), kind="STORY")
        first, second = [b for b in item["blocks"] if b["role"] == "BODY"]
        assert first["text"].endswith("इसके बाद सभापति ने सभी से") and second["text"] == end
        assert second["provenance"]["continuesPrevious"] == first["bbox"]
        assert ("BODY_INCOMPLETE" in {flag["code"] for flag in item["flags"]}) == incomplete


def test_a_byline_under_its_headline_is_not_the_next_storys_title():
    def unit(text, top, size, font, color=0):
        box = (50, top, 300, top + size)
        line = {"text": text, "box": box, "size": size, "color": color, "provenance": {"font": font}}
        return Unit([line], "TEXT", 1.0, 0)

    prose = unit("क" * 80, 40, 10, "Body")
    byline = unit("सत्या शर्मा", 90, 10, "Bold", 1)
    assert _trailing_head(byline, [prose, byline], 10)
    head = unit("अगली खबर का शीर्षक", 68, 20, "Head")
    assert not _trailing_head(byline, [prose, head, byline], 10)
