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
}
