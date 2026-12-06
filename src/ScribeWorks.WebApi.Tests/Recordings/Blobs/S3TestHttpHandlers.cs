using System.Net;
using System.Text;

namespace ScribeWorks.WebApi.Tests.Recordings.Blobs;

// Handlers injected through AmazonS3Config.HttpClientFactory in S3 tests only.
internal static class S3TestHttpHandlers
{
    public const string AccessDeniedXml =
        """
        <?xml version="1.0" encoding="UTF-8"?>
        <Error><Code>AccessDenied</Code><Message>Access Denied</Message><RequestId>test</RequestId><HostId>test</HostId></Error>
        """;

    public const string PermanentRedirectXml =
        """
        <?xml version="1.0" encoding="UTF-8"?>
        <Error><Code>PermanentRedirect</Code><Message>The bucket is in this region</Message><Endpoint>other.example</Endpoint><Bucket>bucket</Bucket></Error>
        """;

    internal class TrackingBodyStream : MemoryStream
    {
        public bool BodyDisposed { get; private set; }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                BodyDisposed = true;
            }

            base.Dispose(disposing);
        }
    }

    internal sealed class CancelWhenGetReturnsHandler(HttpMessageHandler inner) : DelegatingHandler(inner)
    {
        public TaskCompletionSource BodyReady { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public TaskCompletionSource ContinueAfterBodyReady { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public TrackingBodyStream? ReturnedBody { get; private set; }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var response = await base.SendAsync(request, cancellationToken).ConfigureAwait(false);
            if (!IsObjectGet(request) || response.Content is null)
            {
                return response;
            }

            await using var original = await response.Content.ReadAsStreamAsync(cancellationToken).ConfigureAwait(false);
            var tracked = new TrackingBodyStream();
            await original.CopyToAsync(tracked, cancellationToken).ConfigureAwait(false);
            tracked.Position = 0;
            response.Content = new StreamContent(tracked);
            try
            {
                BodyReady.TrySetResult();
                await using (cancellationToken.Register(
                    static state => ((TaskCompletionSource)state!).TrySetResult(),
                    ContinueAfterBodyReady))
                {
                    await ContinueAfterBodyReady.Task.ConfigureAwait(false);
                }

                cancellationToken.ThrowIfCancellationRequested();
            }
            catch (OperationCanceledException)
            {
                await tracked.DisposeAsync().ConfigureAwait(false);
                ReturnedBody = tracked;
                throw;
            }

            ReturnedBody = tracked;
            return response;
        }

        private static bool IsObjectGet(HttpRequestMessage request)
            => request.Method == HttpMethod.Get
               && request.RequestUri is not null
               && !request.RequestUri.Query.Contains("list-type=2", StringComparison.Ordinal);
    }

    internal sealed class RecordingGetObjectHandler(HttpMessageHandler inner) : DelegatingHandler(inner)
    {
        internal List<string> RangeHeaders { get; } = [];

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            if (IsObjectGet(request))
            {
                RangeHeaders.Add(request.Headers.Range?.ToString() ?? "");
            }

            return await base.SendAsync(request, cancellationToken).ConfigureAwait(false);
        }

        private static bool IsObjectGet(HttpRequestMessage request)
            => request.Method == HttpMethod.Get
               && request.RequestUri is not null
               && !request.RequestUri.Query.Contains("list-type=2", StringComparison.Ordinal);
    }

    internal sealed class InterceptListObjectsHandler(HttpMessageHandler inner) : DelegatingHandler(inner)
    {
        public HttpResponseMessage? ListObjectsResponse { get; init; }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            if (IsListObjects(request) && ListObjectsResponse is not null)
            {
                return ListObjectsResponse;
            }

            return await base.SendAsync(request, cancellationToken).ConfigureAwait(false);
        }

        private static bool IsListObjects(HttpRequestMessage request)
            => request.Method == HttpMethod.Get
               && request.RequestUri is not null
               && request.RequestUri.Query.Contains("list-type=2", StringComparison.Ordinal);
    }

    internal static HttpResponseMessage XmlError(HttpStatusCode status, string xml)
        => new(status)
        {
            Content = new StringContent(xml, Encoding.UTF8, "application/xml"),
        };

    internal sealed class FailingGetObjectHandler(HttpMessageHandler inner) : DelegatingHandler(inner)
    {
        public TrackingBodyStream? LastBody { get; private set; }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            var response = await base.SendAsync(request, cancellationToken).ConfigureAwait(false);
            if (IsObjectGet(request) && response.Content is not null)
            {
                await using var original = await response.Content.ReadAsStreamAsync(cancellationToken).ConfigureAwait(false);
                var tracked = new ThrowingReadStream();
                await original.CopyToAsync(tracked, cancellationToken).ConfigureAwait(false);
                tracked.Position = 0;
                LastBody = tracked;
                response.Content = new StreamContent(tracked);
            }

            return response;
        }

        private static bool IsObjectGet(HttpRequestMessage request)
            => request.Method == HttpMethod.Get
               && request.RequestUri is not null
               && !request.RequestUri.Query.Contains("list-type=2", StringComparison.Ordinal);

        private sealed class ThrowingReadStream : TrackingBodyStream
        {
            public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default)
                => ValueTask.FromException<int>(new IOException("Body read failed."));
        }
    }
}