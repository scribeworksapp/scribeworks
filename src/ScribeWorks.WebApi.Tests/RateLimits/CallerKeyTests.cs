using System.Net;
using ScribeWorks.WebApi.Infrastructure.RateLimits;

namespace ScribeWorks.WebApi.Tests.RateLimits;

// Who a rate limit counts a call against: the remote address, an IPv4-mapped IPv6 address as its IPv4 and an IPv6 address as
// its /64 (scope id dropped).
[TestFixture]
public class CallerKeyTests
{
    [TestCase("198.51.100.1", "198.51.100.1")]
    [TestCase("::ffff:198.51.100.7", "198.51.100.7")]
    [TestCase("2001:db8:1:2:3:4:5:6", "2001:db8:1:2::/64")]
    [TestCase("2001:db8:1:2:ffff:ffff:ffff:ffff", "2001:db8:1:2::/64")]
    [TestCase("fe80::1%3", "fe80::/64")]
    public void CallerKey_For_ShouldKeyByCaller(string address, string expected)
    {
        CallerKey.For(IPAddress.Parse(address)).ShouldBe(expected);
    }

    [Test]
    public void CallerKey_WhenNoAddress_ShouldBeUnknown()
    {
        CallerKey.For(null).ShouldBe(CallerKey.UNKNOWN);
    }

    [Test]
    public void CallerKey_WhenNextSlash64_ShouldDiffer()
    {
        CallerKey.For(IPAddress.Parse("2001:db8:1:3::1")).ShouldNotBe(CallerKey.For(IPAddress.Parse("2001:db8:1:2::1")));
    }
}
