package com.yakiquiz.app;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import jp.hiroshiba.voicevoxcore.AccentPhrase;
import jp.hiroshiba.voicevoxcore.Mora;

/** Keep OpenJTalk's phrase boundaries. Only repair phonemes aligned to known words. */
final class JaProsody {
    private JaProsody() {}
    private static final Pattern GREETING = Pattern.compile("^(こんにちは|こんばんは|こんにちわ|こんばんわ)(?:$|[。、！？「」ー〜ァ-ヺ])");
    private static final Pattern TOPIC = Pattern.compile("^(私|わたし|ワタシ)は");

    static boolean naturalQuery(String text) {
        return GREETING.matcher(text).find() || TOPIC.matcher(text).find();
    }

    static boolean repair(String text, List<AccentPhrase> phrases) {
        if (phrases == null || !naturalQuery(text)) return false;
        boolean topic = TOPIC.matcher(text).find();
        String expected = topic ? "ワタシワ" : text.startsWith("こんにち") ? "コンニチワ" : "コンバンワ";
        List<Mora> prefix = new ArrayList<>();
        for (AccentPhrase p : phrases) {
            if (p == null || p.moras == null) return false;
            for (Mora m : p.moras) {
                if (m == null) return false;
                prefix.add(m);
                if (prefix.size() == expected.length()) break;
            }
            if (prefix.size() == expected.length()) break;
            if (p.pauseMora != null) return false;
        }
        if (prefix.size() != expected.length()) return false;
        // Validate the whole prefix before editing. Do not change は in はじめて or はな.
        for (int i=0; i<prefix.size(); i++) {
            String wanted = expected.substring(i,i+1);
            String actual = prefix.get(i).text;
            if (!wanted.equals(actual) && !("ワ".equals(wanted) && "ハ".equals(actual))) return false;
        }
        boolean changed=false;
        for (int i=0; i<prefix.size(); i++) {
            Mora m=prefix.get(i);
            if (expected.charAt(i)=='ワ' && (!"w".equals(m.consonant) || !"ワ".equals(m.text))) {
                m.text="ワ"; m.consonant="w"; m.vowel="a";
                changed=true;
            }
        }
        return changed;
    }
}
