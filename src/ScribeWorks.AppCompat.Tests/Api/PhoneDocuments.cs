namespace ScribeWorks.AppCompat.Tests.Api;

// Small phone documents for the api tests: one reply (Rec), one request (Req) and a route for each.
// They are written with single quotes, which Json turns into double quotes.
public static class PhoneDocuments
{
    public static readonly string REPLY = Json("{'type':'object','required':['id','words'],'properties':{'id':{'type':'string'},'words':{'type':'string'}}}");

    public static readonly string REQUEST = Json("{'type':'object','required':['title'],'properties':{'title':{'type':'string','maxLength':200}}}");

    private const string GET_ROUTE = "'/api/recordings/{id}':{'get':{'parameters':[{'name':'id','in':'path','required':true,'schema':{'type':'string'}}],'responses':{'200':{'description':'ok','content':{'application/json':{'schema':{'$ref':'#/components/schemas/Rec'}}}}}}}";

    private const string POST_ROUTE = "'/api/recordings':{'post':{'requestBody':{'required':true,'content':{'application/json':{'schema':{'$ref':'#/components/schemas/Req'}}}},'responses':{'204':{'description':'ok'}}}}";

    public static string Json(string singleQuoted) => singleQuoted.Replace('\'', '"');

    public static string Make(string? reply = null, string? request = null, bool withPostRoute = true, string? extraSchemas = null)
        => Json("{'openapi':'3.1.0','info':{'title':'t','version':'1'},'paths':{" + GET_ROUTE + (withPostRoute ? "," + POST_ROUTE : "") + "},'components':{'schemas':{'Rec':")
            + (reply ?? REPLY) + ",\"Req\":" + (request ?? REQUEST) + (extraSchemas == null ? "" : "," + extraSchemas) + "}}}";

    public static string WithState(params string[] values)
        => Make(reply: Json("{'type':'object','required':['id'],'properties':{'id':{'type':'string'},'state':{'type':'string','enum':[")
            + string.Join(",", values.Select(v => $"\"{v}\"")) + "]}}}");

    public static string OpenValues(params string[] entries)
        => Json("{'open':{'voice':[") + string.Join(",", entries.Select(e => $"\"{e}\"")) + Json("]},'closed':{}}");
}
