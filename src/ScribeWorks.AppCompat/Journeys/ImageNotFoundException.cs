namespace ScribeWorks.AppCompat.Journeys;

// The registry has no such image: for a commit's tag, publishing skipped that commit.
public sealed class ImageNotFoundException(string image) : JourneyServerException($"The image {image} does not exist.")
{
}
