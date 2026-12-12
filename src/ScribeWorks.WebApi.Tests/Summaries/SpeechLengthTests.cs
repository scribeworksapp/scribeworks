using ScribeWorks.WebApi.Features.Summaries.Engine;

namespace ScribeWorks.WebApi.Tests.Summaries;

// Unit tests for a pure helper (the one allowed kind besides black-box API tests).
[TestFixture]
public class SpeechLengthTests
{
    [Test]
    public void Exact_WhenLinesEndInFractions_ShouldNotRoundEachLine()
    {
        SpeechLength.Exact([new string('ก', 9)]).ShouldBe(2.0);
        SpeechLength.Exact(["a b", new string('ก', 3)]).ShouldBe(2 + 3 / 4.5, 1e-9);
        SpeechLength.Words(["a b", new string('ก', 3)]).ShouldBe(2);
    }

    [Test]
    public void Words_WhenSpaceSeparated_ShouldCountWords()
    {
        SpeechLength.Words(["one two  three", "four\nfive"]).ShouldBe(5);
    }

    [Test]
    public void Words_WhenPunctuationStandsAlone_ShouldNotCountIt()
    {
        SpeechLength.Words(["well - okay ..."]).ShouldBe(2);
    }

    [Test]
    public void Words_WhenThai_ShouldCountCharactersOverAverageWordLength()
    {
        SpeechLength.Words([new string('ก', 90)]).ShouldBe(20);
    }

    [Test]
    public void Words_WhenThaiSpokenNoteOfThreeMinutes_ShouldBeLongEnough()
    {
        var thai = "เรื่องแรก ก๊อกน้ำในครัวยังหยดอยู่ พรุ่งนี้เช้าต้องโทรหาช่างประปา ขอให้มาวันพฤหัสบดี ไม่ใช่วันศุกร์ เพราะผู้เช่าจะย้ายเข้าวันศุกร์";
        SpeechLength.IsLongEnough(Enumerable.Repeat(thai, 5)).ShouldBeTrue();
    }

    [Test]
    public void Words_WhenChinese_ShouldCountCharactersOverAverageWordLength()
    {
        SpeechLength.Words([new string('你', 170)]).ShouldBe(100);
    }

    [Test]
    public void Words_WhenMixedThaiAndEnglish_ShouldAddBoth()
    {
        SpeechLength.Words(["ok กกกกกกกกก deadline"]).ShouldBe(4);
    }

    [Test]
    public void Words_WhenLaoKhmerBurmese_ShouldNotBeZero()
    {
        SpeechLength.Words(["ສະບາຍດີທຸກຄົນ", "សួស្តីអ្នកទាំងអស់គ្នា", "မင်္ဂလာပါ"]).ShouldBeGreaterThan(3);
    }

    [Test]
    public void IsLongEnough_WhenEmpty_ShouldBeFalse()
    {
        SpeechLength.IsLongEnough([]).ShouldBeFalse();
    }

    [Test]
    public void IsLongEnough_WhenExactly80Words_ShouldBeTrue()
    {
        SpeechLength.IsLongEnough([string.Join(' ', Enumerable.Repeat("w", 80))]).ShouldBeTrue();
        SpeechLength.IsLongEnough([string.Join(' ', Enumerable.Repeat("w", 79))]).ShouldBeFalse();
    }
}
