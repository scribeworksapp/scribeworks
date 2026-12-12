using ScribeWorks.WebApi.Features.Cleanup.Engine;
using ScribeWorks.WebApi.Features.Vocabulary;

namespace ScribeWorks.WebApi.Tests.Cleanup.Engine;

[TestFixture]
public class MeaningGuardTests
{
    [Test]
    public void MeaningGuard_WhenPolishedRewordsButKeepsContentWords_ShouldKeep()
    {
        var raw = "so um the the team will ship the new billing page on friday and then we will watch the errors";
        var clean = "The team will ship the new billing page on Friday, and we will then watch for errors.";

        MeaningGuard.Keep(raw, clean, CleanupMode.Polished).ShouldBeTrue();
    }

    [Test]
    public void MeaningGuard_WhenCleanSaysSomethingElse_ShouldRejectInEveryMode()
    {
        var raw = "the budget is twelve thousand dollars";
        var clean = "Lunch will be served at noon.";

        new[] { CleanupMode.Verbatim, CleanupMode.Light, CleanupMode.Polished }
            .Select(m => MeaningGuard.Keep(raw, clean, m)).ShouldBe([false, false, false]);
    }

    [Test]
    public void MeaningGuard_WhenOnlyFillersAreRemoved_ShouldKeepInLight()
    {
        MeaningGuard.Keep("um uh so like we ship it", "We ship it.", CleanupMode.Light).ShouldBeTrue();
    }

    [Test]
    public void MeaningGuard_WhenRawHasOnlyFillers_ShouldKeep()
    {
        MeaningGuard.Keep("um", "", CleanupMode.Verbatim).ShouldBeTrue();
    }

    [Test]
    public void MeaningGuard_WhenVerbatimDropsTooMuch_ShouldRejectWhereLightWouldKeep()
    {
        var raw = "one two three four five six seven eight nine ten";
        var clean = "one two three four five six seven eight";

        MeaningGuard.Keep(raw, clean, CleanupMode.Verbatim).ShouldBeFalse();
        MeaningGuard.Keep(raw, clean, CleanupMode.Light).ShouldBeTrue();
    }

    [Test]
    public void MeaningGuard_WhenThaiKeepsItsText_ShouldKeepAndWhenItChangesShouldReject()
    {
        var raw = "วันนี้เราจะคุยกันเรื่องงบประมาณของโครงการใหม่";

        MeaningGuard.Keep(raw, "วันนี้เราจะคุยกันเรื่องงบประมาณของโครงการใหม่ค่ะ", CleanupMode.Light).ShouldBeTrue();
        MeaningGuard.Keep(raw, "พรุ่งนี้ฝนจะตกหนักทั่วภาคเหนือ", CleanupMode.Light).ShouldBeFalse();
    }

    // Each row: language, a raw line with fillers (hesitation sounds before the content), the clean line that lost only the
    // fillers, and a clean line that lost content words as well. Without the language's fillers the first would be rejected.
    [TestCase("es", "ehm ehm ehm ehm vamos a enviar el informe hoy", "Vamos a enviar el informe hoy.", "Vamos a enviar.")]
    [TestCase("fr", "euh euh heu nous allons envoyer le rapport aujourd'hui", "Nous allons envoyer le rapport aujourd'hui.", "Nous allons envoyer.")]
    [TestCase("de", "äh äh ähm wir schicken den Bericht noch heute ab", "Wir schicken den Bericht noch heute ab.", "Wir schicken den Bericht.")]
    [TestCase("it", "ehm ehm ehm ehm spediamo il rapporto oggi stesso", "Spediamo il rapporto oggi stesso.", "Spediamo il rapporto.")]
    [TestCase("pt", "ahn ahn ahn ahn vamos enviar o relatório hoje mesmo", "Vamos enviar o relatório hoje mesmo.", "Vamos enviar o relatório.")]
    [TestCase("nl", "ehm ehm ehm ehm we sturen het rapport vandaag nog op", "We sturen het rapport vandaag nog op.", "We sturen het rapport.")]
    [TestCase("ru", "ээ ээ эм мы отправим отчет сегодня же вечером", "Мы отправим отчет сегодня же вечером.", "Мы отправим отчет.")]
    [TestCase("hi", "उम्म हम्म अं हम रिपोर्ट आज ही भेजेंगे", "हम रिपोर्ट आज ही भेजेंगे।", "हम रिपोर्ट भेजेंगे।")]
    [TestCase("id", "ehm ehm emm emm kita kirim laporan itu hari ini juga", "Kita kirim laporan itu hari ini juga.", "Kita kirim laporan.")]
    [TestCase("vi", "ờ ừm ờm chúng ta gửi báo cáo ngay hôm nay", "Chúng ta gửi báo cáo ngay hôm nay.", "Chúng ta gửi.")]
    [TestCase("ko", "음 어 흠 우리는 보고서를 오늘 바로 보냅니다", "우리는 보고서를 오늘 바로 보냅니다.", "우리는 보냅니다.")]
    [TestCase("th", "เอ่ออืมเอ่ออืมเอ่ออืมเราจะส่งรายงานให้ทุกคนภายในวันนี้", "เราจะส่งรายงานให้ทุกคนภายในวันนี้", "เราจะส่งรายงาน")]
    [TestCase("ja", "えーとえっとまあえーと私たちは今日中に報告書を送ります", "私たちは今日中に報告書を送ります。", "私たちは送ります。")]
    [TestCase("zh", "呃嗯呃嗯呃我们今天就把报告发给大家", "我们今天就把报告发给大家。", "我们今天发给大家。")]
    public void MeaningGuard_WhenOtherLanguage_ShouldKeepALineThatLostOnlyFillersAndRejectOneThatLostContent(
        string language, string raw, string withoutFillers, string withoutContent)
    {
        MeaningGuard.Keep(raw, withoutFillers, CleanupMode.Light).ShouldBeTrue(language);
        MeaningGuard.Keep(raw, withoutContent, CleanupMode.Light).ShouldBeFalse(language);
    }

    [Test]
    public void MeaningGuard_WhenAListedTermIsReplacedOrShortened_ShouldNotKeepTheLine()
    {
        var term = new MergedTerm(Guid.NewGuid(), "PostgreSQL", [], "mine", false, null);
        var vocabulary = new MergedVocabulary([term], VocabularyResolver.StampOf([term]));
        var raw = "we upgrade PostgreSQL in January and the team owns the plan";

        MeaningGuard.KeepsTerms(raw, "We upgrade PostgreSQL in January, and the team owns the plan.", vocabulary).ShouldBeTrue();
        MeaningGuard.KeepsTerms(raw, "We upgrade Postgres in January, and the team owns the plan.", vocabulary).ShouldBeFalse();
        MeaningGuard.KeepsTerms("we upgrade in January", "We upgrade in January.", vocabulary).ShouldBeTrue();
        MeaningGuard.KeepsTerms("we upgrade in January", "We upgrade PostgreSQL in January.", vocabulary).ShouldBeFalse();
    }

    [Test]
    public void MeaningGuard_WhenLightOrVerbatimAddsWords_ShouldNotKeepTheLineButPolishedMay()
    {
        var raw = "before that someone needs to check the extensions uh the PostgreSQL upgrade fails if one of them is missing";
        var clean = "Before that someone needs to check the extensions, Okonkwo owns the plan and the PostgreSQL upgrade fails if one of them is missing.";

        MeaningGuard.Keep(raw, clean, CleanupMode.Light).ShouldBeFalse();
        MeaningGuard.Keep(raw, clean, CleanupMode.Verbatim).ShouldBeFalse();
        MeaningGuard.Keep(raw, clean, CleanupMode.Polished).ShouldBeTrue();
        MeaningGuard.Keep(raw, "Before that, someone needs to check the extensions: the PostgreSQL upgrade fails if one is missing.", CleanupMode.Light).ShouldBeTrue();
    }

    [Test]
    public void MeaningGuard_WhenLightOrVerbatimChangesOrDropsAFigure_ShouldNotKeepTheLine()
    {
        var raw = "so today it is all about locks which is how the planner works without blocking each other. Point 88.";

        MeaningGuard.Keep(raw, "So today it is all about locks, which is how the planner works without blocking each other. Point 80.", CleanupMode.Light).ShouldBeFalse();
        MeaningGuard.Keep(raw, "So today it is all about locks, which is how the planner works without blocking each other.", CleanupMode.Verbatim).ShouldBeFalse();
        MeaningGuard.Keep(raw, "So today it is all about locks, which is how the planner works without blocking each other. Point 88.", CleanupMode.Light).ShouldBeTrue();
        MeaningGuard.Keep("we do it in fifteen days", "We do it in 15 days.", CleanupMode.Polished).ShouldBeTrue();
    }

    private static MergedVocabulary Vocabulary(params string[] writeAs)
    {
        var terms = writeAs.Select(w => new MergedTerm(Guid.NewGuid(), w, [], "mine", false, null)).ToList();
        return new MergedVocabulary(terms, VocabularyResolver.StampOf(terms));
    }

    [TestCase("PostgreSQL", "we upgrade postgresql in January", "We upgrade Postgres in January.", false)]
    [TestCase("PostgreSQL", "we upgrade postgresql in January", "We upgrade Loki in January.", false)]
    [TestCase("PostgreSQL", "we upgrade postgresql in January", "We upgrade postgresql in January.", true)]
    [TestCase("PostgreSQL", "we upgrade PostgreSQL in January", "We upgrade postgresql in January.", false)]
    [TestCase("SLO", "we are slowly rolling it out", "We are slowly rolling out the SLO.", false)]
    [TestCase("SLO", "we are slowly rolling it out", "We are slowly rolling it out.", true)]
    [TestCase("Helm", "he took the helm and the helmets", "He took the helm and the helmets.", true)]
    [TestCase("Helm", "he took the helm", "He took the Helm.", true)]
    [TestCase("Helm", "he took the Helm charts", "He took the helm charts.", false)]
    [TestCase("Kubernetes", "ตอนนี้เราย้ายไปใช้Kubernetesแล้วนะครับ", "ตอนนี้เราย้ายไปใช้ Kubernetes แล้วนะครับ", true)]
    [TestCase("Kubernetes", "ตอนนี้เราย้ายไปใช้Kubernetesแล้วนะครับ", "ตอนนี้เราย้ายไปใช้คูเบอร์เนติสแล้วนะครับ", false)]
    [TestCase("Kubernetes", "ตอนนี้เราย้ายไปใช้ระบบแล้วนะครับ", "ตอนนี้เราย้ายไปใช้Kubernetesแล้วนะครับ", false)]
    [TestCase("Kubernetes", "ตอนนี้เราย้ายไปใช้kubernetesแล้วนะครับ", "ตอนนี้เราย้ายไปใช้คูเบอร์เนติสแล้วนะครับ", false)]
    [TestCase("Kubernetes", "ตอนนี้เราย้ายไปใช้kubernetesแล้วนะครับ", "ตอนนี้เราย้ายไปใช้ kubernetes แล้วนะครับ", true)]
    public void MeaningGuard_KeepsTerms_ShouldMatchWholeWordsAndTheCaseRules(string term, string raw, string clean, bool expected)
    {
        MeaningGuard.KeepsTerms(raw, clean, Vocabulary(term)).ShouldBe(expected);
    }

    [TestCase("we raised 1000 units at 5pm", "We raised 1,000 units at 5 pm.", true)]
    [TestCase("we raised 1,000 units", "We raised 1000 units.", true)]
    [TestCase("the rate is 99.5 percent", "The rate is 99.5 percent.", true)]
    [TestCase("the rate is 99.5 percent", "The rate is 99.6 percent.", false)]
    [TestCase("Point 88.", "Point 80.", false)]
    [TestCase("Point 88.", "Point.", false)]
    [TestCase("Point.", "Point 88.", false)]
    [TestCase("วันนี้เราจะคุยกันเรื่องงบประมาณของโครงการใหม่และแผนการย้ายข้อมูลทั้งหมดในวันที่ 88 ครับ", "วันนี้เราจะคุยกันเรื่องงบประมาณของโครงการใหม่และแผนการย้ายข้อมูลทั้งหมดในวันที่ 80 ครับ", false)]
    [TestCase("วันนี้เราจะคุยกันเรื่องงบประมาณของโครงการใหม่และแผนการย้ายข้อมูลทั้งหมดในวันที่ 88 ครับ", "วันนี้เราจะคุยกันเรื่องงบประมาณของโครงการใหม่และแผนการย้ายข้อมูลทั้งหมดในวันที่ครับ", false)]
    [TestCase("ประชุมวันที่ 88 ครับ", "ประชุมวันที่ 80 ครับ", false)]
    [TestCase("ประชุมวันที่ 88 ครับ", "ประชุมวันที่ ๘๘ ครับ", true)]
    [TestCase("ประชุมวันที่ ๘๘ ครับ", "ประชุมวันที่ ๘๐ ครับ", false)]
    [TestCase("今日は朝から会議室でプロジェクトの進み具合と来月の予算についてみんなで話し合い８８件の項目を確認しました", "今日は朝から会議室でプロジェクトの進み具合と来月の予算についてみんなで話し合い８０件の項目を確認しました。", false)]
    [TestCase("今日は８８件です", "今日は８０件です。", false)]
    [TestCase("今日は８８件です", "今日は88件です。", true)]
    [TestCase("我们今天上午在会议室里讨论了项目的进展和下个月的预算然后一共发了88份报告给所有同事", "我们今天上午在会议室里讨论了项目的进展和下个月的预算然后一共发了报告给所有同事。", false)]
    [TestCase("我们今天发了88份报告", "我们今天发了报告。", false)]
    public void MeaningGuard_WhenLightOrVerbatim_ShouldCompareFiguresInEveryScript(string raw, string clean, bool expected)
    {
        MeaningGuard.Keep(raw, clean, CleanupMode.Light).ShouldBe(expected);
        MeaningGuard.Keep(raw, clean, CleanupMode.Verbatim).ShouldBe(expected);
    }

    [Test]
    public void MeaningGuard_WhenPolishedChangesAFigure_ShouldStillKeepTheLine()
    {
        MeaningGuard.Keep("we do it in fifteen days at 88 sites", "We do it in 15 days at 80 sites.", CleanupMode.Polished).ShouldBeTrue();
    }

    [Test]
    public void MeaningGuard_WhenLightOrVerbatimAddsAWordToSpacelessText_ShouldNotKeepTheLine()
    {
        var raw = "ตอนนี้เราย้ายไปใช้ระบบใหม่แล้วนะครับก็คือมันค่อนข้างเสถียรขึ้นมาก";

        MeaningGuard.Keep(raw, "เรียกตอนนี้เราย้ายไปใช้ระบบใหม่แล้วนะครับก็คือมันค่อนข้างเสถียรขึ้นมาก", CleanupMode.Light).ShouldBeFalse();
        MeaningGuard.Keep(raw, "เรียกตอนนี้เราย้ายไปใช้ระบบใหม่แล้วนะครับก็คือมันค่อนข้างเสถียรขึ้นมาก", CleanupMode.Verbatim).ShouldBeFalse();
        MeaningGuard.Keep(raw, "เรียกตอนนี้เราย้ายไปใช้ระบบใหม่แล้วนะครับก็คือมันค่อนข้างเสถียรขึ้นมาก", CleanupMode.Polished).ShouldBeTrue();
    }

    [Test]
    public void MeaningGuard_WhenLightOnlyAddsSpacesPunctuationOrDropsAFiller_ShouldKeepSpacelessText()
    {
        var raw = "เอ่อโอเคเริ่มประชุมกันเลยนะครับวันนี้คุณสมชายจะรายงานเรื่องระบบใหม่";

        MeaningGuard.Keep(raw, "โอเค เริ่มประชุมกันเลยนะครับ วันนี้ คุณสมชาย จะรายงานเรื่องระบบใหม่", CleanupMode.Light).ShouldBeTrue();
        MeaningGuard.Keep(raw, "เอ่อ โอเค, เริ่มประชุมกันเลยนะครับ วันนี้คุณสมชายจะรายงานเรื่องระบบใหม่", CleanupMode.Verbatim).ShouldBeTrue();
        MeaningGuard.Keep("今日は八時にえーと会議を始めます", "今日は八時に会議を始めます。", CleanupMode.Light).ShouldBeTrue();
    }
}
