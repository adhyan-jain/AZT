"""What staff read about a file, in plain English and Hindi."""

ISSUES = {
    "NOT_A_PDF": ("This is not a PDF file", "यह PDF फ़ाइल नहीं है"),
    "ENCRYPTED": ("The PDF is locked with a password. Export it without one and upload again.",
                  "PDF पर पासवर्ड लगा है। बिना पासवर्ड के एक्सपोर्ट करके दोबारा अपलोड करें।"),
    "CORRUPT": ("The PDF is damaged and cannot be opened. Export it again and upload.",
                "PDF खराब है और खुल नहीं रही। दोबारा एक्सपोर्ट करके अपलोड करें।"),
    "EMPTY": ("The PDF has no pages", "PDF में कोई पन्ना नहीं है"),
    "TOO_MANY_PAGES": ("The PDF has too many pages", "PDF में बहुत ज़्यादा पन्ने हैं"),
    "CHECKSUM_MISMATCH": ("The stored file differs from your file. Upload it again.",
                          "जमा हुई फ़ाइल आपकी फ़ाइल से अलग है। दोबारा अपलोड करें।"),
    "NO_USABLE_PAGE": ("No page of this file could be read", "इस फ़ाइल का कोई भी पन्ना पढ़ा नहीं जा सका"),
    "PAGE_UNREADABLE": ("This page could not be read", "यह पन्ना पढ़ा नहीं जा सका"),
    "PAGE_NOT_RENDERED": ("The image of this page could not be made", "इस पन्ने की तस्वीर नहीं बन सकी"),
    "TEXT_NOT_READ": ("The text of this page could not be read, so search will not find it",
                      "इस पन्ने का पाठ पढ़ा नहीं जा सका, इसलिए यह खोज में नहीं आएगा"),
    "ENCRYPTED_NO_PASSWORD": ("The PDF has security settings but opens without a password",
                              "PDF में सुरक्षा सेटिंग है, पर बिना पासवर्ड के खुलती है"),
    "TRUNCATED": ("The file may be incomplete. Check the last pages.",
                  "फ़ाइल अधूरी हो सकती है। आखिरी पन्ने जाँच लें।"),
    "ROTATED": ("This page is turned sideways in the file", "फ़ाइल में यह पन्ना घूमा हुआ है"),
    "NO_TRIM_BOX": ("No trim marks found, so printing margins may show",
                    "ट्रिम के निशान नहीं मिले, इसलिए छपाई के हाशिये दिख सकते हैं"),
    "DUPLICATE_PAGE": ("This page looks the same as page {other}", "यह पन्ना पृष्ठ {other} जैसा ही दिखता है"),
    "DOUBLE_SPREAD": ("This page looks like two pages side by side",
                      "यह पन्ना दो पन्नों को साथ जोड़कर बना लगता है"),
    "PAGE_SIZE_DIFFERS": ("This page is a different size from the others",
                          "इस पन्ने का आकार बाकी पन्नों से अलग है"),
}


# Flags on review candidates.
FLAGS = {
    "AD_PAGE": ("The page is headed as advertising", "पन्ने के ऊपर विज्ञापन लिखा है"),
    "MASTHEAD": ("Masthead of the paper", "अख़बार का शीर्ष भाग"),
    "FOLIO": ("Running head or foot of the page", "पन्ने का ऊपरी या निचला पट्टा"),
    "BANNER": ("A banner printed on several pages", "कई पन्नों पर छपा बैनर"),
    "TEASER": ("Pointer to another page", "दूसरे पन्ने की ओर इशारा"),
    "MIXED_SIGNALS": ("Reads partly like news and partly like an advertisement. Check which it is.",
                      "यह कुछ ख़बर और कुछ विज्ञापन जैसा है। जाँचें कि क्या है।"),
    "LITTLE_TEXT": ("Too little text to tell what this is", "पाठ बहुत कम है, इसलिए पहचान पक्की नहीं"),
    "UNRESOLVED_REGION": ("This part could not be placed in any item", "यह हिस्सा किसी ख़बर में नहीं रखा जा सका"),
    "NOTHING_READ": ("Nothing on this page could be read. Look at the page.",
                     "इस पन्ने पर कुछ पढ़ा नहीं जा सका। पन्ना देख लें।"),
    "IMAGE_ONLY": ("A picture with no text beside it", "सिर्फ़ चित्र है, साथ में पाठ नहीं"),
    "ASSIGNED_BY_NEIGHBOUR": ("A column was added because it sits beside this story. Check it.",
                              "बगल का कॉलम इस ख़बर में जोड़ा गया है। जाँच लें।"),
    "CONTINUATION_UNMATCHED": ("The rest of this story was not found", "इस ख़बर का बाकी हिस्सा नहीं मिला"),
    "CONTINUATION_DOUBTFUL": ("Joined with a part on another page. Check the join.",
                              "दूसरे पन्ने के हिस्से से जोड़ा गया है। जोड़ जाँच लें।"),
    "PARTLY_REVIEWED": ("Some parts are already in an item you reviewed", "कुछ हिस्से पहले जाँची गई प्रविष्टि में हैं"),
}


def flag(code: str, page: int | None = None) -> dict:
    message, hindi = FLAGS[code]
    found = {"code": code, "message": message, "messageHi": hindi}
    return found if page is None else found | {"page": page}


def issue(code: str, severity: str, page: int | None = None, **values) -> dict:
    message, hindi = ISSUES[code]
    return {"code": code, "severity": severity, "message": message.format(**values),
            "messageHi": hindi.format(**values), "page": page}
