package com.yakiquiz.app;
import java.util.*;
import jp.hiroshiba.voicevoxcore.*;
public class ProsodyTest {
    static void check(String text, String input, String output) {
        AccentPhrase phrase = new AccentPhrase();
        phrase.moras = new ArrayList<>();
        for (String s:input.split("")) {
            Mora m=new Mora(); m.text=s;m.consonant=s.equals("ハ")?"h":"w";m.vowel="a";phrase.moras.add(m);
        }
        boolean changed=JaProsody.repair(text, Collections.singletonList(phrase));
        StringBuilder got=new StringBuilder();
        for(Mora m:phrase.moras){got.append(m.text);if("ワ".equals(m.text)&&!"w".equals(m.consonant))throw new AssertionError(text);}
        if(!output.equals(got.toString()) || changed==input.equals(output))throw new AssertionError(text+got);
    }
    public static void main(String[] args){
        check("こんにちは","コンニチハ","コンニチワ");check("こんばんは。","コンバンハ","コンバンワ");
        check("私ははじめてです","ハタシハハジメテデス","ワタシワハジメテデス");
        check("私は学生です。","ワタシワガクセーデス","ワタシワガクセーデス");
        check("はは","ハハ","ハハ");check("は","ハ","ハ");check("私立","シリツ","シリツ");
        check("こんにちは","ハナ","ハナ");System.out.println("OK aligned phoneme repairs and negative cases");
    }
}
