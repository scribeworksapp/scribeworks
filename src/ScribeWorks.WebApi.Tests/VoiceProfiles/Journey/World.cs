namespace ScribeWorks.WebApi.Tests.VoiceProfiles.Journey;

// Mara is the admin; Sam owns the recordings and has no profile; Lena, Ben and Dana have profiles; the stranger has an account and nothing else.
public sealed record World(Member Mara, Member Sam, Member Lena, Member Ben, Member Dana, Member Stranger)
{
    public const float LENA = 10, BEN = 20, DANA = 30, CUSTOMER = 40, SAM = 50;

    public IEnumerable<Member> Everyone => [Mara, Sam, Lena, Ben, Dana, Stranger];
}
