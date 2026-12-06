using ScribeWorks.WebApi.Features.Agents.Search;

namespace ScribeWorks.WebApi.Tests.Agents.Search;

public class Fts5QueryTests
{
    [Test]
    public void Fts5Query_WithPlainWords_ShouldQuoteEachOne()
    {
        Fts5Query.Match("ship the beta").ShouldBe("\"ship\" \"the\" \"beta\"");
    }

    [TestCase("NEAR(budget beta)", "\"NEAR\" \"budget\" \"beta\"")]
    [TestCase("\"quoted\" phrase", "\"quoted\" \"phrase\"")]
    [TestCase("bud*", "\"bud\"")]
    [TestCase("-beta", "\"beta\"")]
    [TestCase("title:beta OR ship", "\"title\" \"beta\" \"OR\" \"ship\"")]
    [TestCase("it's a ^caret", "\"it\" \"s\" \"a\" \"caret\"")]
    public void Fts5Query_WithOperators_ShouldKeepOnlyTheWords(string query, string expected)
    {
        Fts5Query.Match(query).ShouldBe(expected);
    }

    [TestCase("")]
    [TestCase("   ")]
    [TestCase("\"*-()")]
    public void Fts5Query_WithNoWords_ShouldBeNull(string query)
    {
        Fts5Query.Match(query).ShouldBeNull();
    }

    [Test]
    public void Fts5Query_WithAccentsAndOtherScripts_ShouldKeepThem()
    {
        Fts5Query.Match("café สวัสดี").ShouldBe("\"café\" \"สวัสดี\"");
    }

    [Test]
    public void Fts5Query_WithManyWords_ShouldCapTheirNumber()
    {
        Fts5Query.Terms(string.Join(' ', Enumerable.Range(0, 40).Select(i => $"w{i}"))).Count.ShouldBe(Fts5Query.MAX_TERMS);
    }
}
