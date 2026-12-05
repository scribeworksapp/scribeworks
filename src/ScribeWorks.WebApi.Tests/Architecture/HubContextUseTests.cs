using System.Reflection;
using Microsoft.AspNetCore.SignalR;
using ScribeWorks.WebApi.Features.Live;

namespace ScribeWorks.WebApi.Tests.Architecture;

// Only Features/Live (and its sub-namespaces) sends to hub connections: everything else raises events through ILiveEvents.
public class HubContextUseTests
{
    private static readonly string LIVE_NAMESPACE = typeof(LiveHub).Namespace!;

    [Test]
    public void HubContext_WhenUsedOutsideLive_ShouldFailTheBuildTest()
    {
        var users = HubContextUsers().ToList();

        users.ShouldContain(typeof(LiveEvents), "the check finds no IHubContext user at all, so it proves nothing");
        users.Where(t => !IsInLive(t)).Select(t => t.FullName).ShouldBeEmpty();
    }

    private static bool IsInLive(Type type)
        => type.Namespace == LIVE_NAMESPACE || (type.Namespace?.StartsWith(LIVE_NAMESPACE + ".", StringComparison.Ordinal) ?? false);

    private static IEnumerable<Type> HubContextUsers()
        => ApiMarker.Assembly.GetTypes().Where(t => t
            .GetConstructors(BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance)
            .SelectMany(c => c.GetParameters())
            .Any(p => IsHubContext(p.ParameterType)));

    private static bool IsHubContext(Type type)
        => type.IsGenericType
            && (type.GetGenericTypeDefinition() == typeof(IHubContext<>) || type.GetGenericTypeDefinition() == typeof(IHubContext<,>));
}
