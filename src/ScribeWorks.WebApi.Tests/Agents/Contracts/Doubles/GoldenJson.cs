using System.Text.Json;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Agents.Contracts.Doubles;

// A golden file read back as the record the controller returns.
internal static class GoldenJson
{
    public static T Read<T>(string goldenPath) => Golden.Load(goldenPath).Deserialize<T>(JsonSerializerOptions.Web)!;
}
