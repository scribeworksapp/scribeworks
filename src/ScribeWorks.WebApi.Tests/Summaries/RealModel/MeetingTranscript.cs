namespace ScribeWorks.WebApi.Tests.Summaries.RealModel;

// A thirty-minute (written as 7:40 of talk and stretched four times: the words are those of a short meeting, the clock is 30:40)
// A thirty-minute product planning meeting between four invented people.
public static class MeetingTranscript
{
    public static RealTranscript Meeting { get; } = RealTranscript.Parse("Weekly planning", "en", "7:40", "Meeting", """
0:00 Dana: Okay, let's get started. Thanks all. Agenda today is three things: the release date for the new onboarding flow, the open bugs from last week's beta, and who is covering support while Marco is away.
0:22 Marco: Quick context on the release. Design signed off the onboarding screens on Monday, and the build has been stable on my side since Tuesday. I think we can ship the week after next.
0:41 Priya: I'd push back a little. We haven't tested it on older Android phones at all. Two of our biggest customers are still on Android 11, and the sign-in screen has a different keyboard behaviour there.
1:05 Dana: How long would a proper test on the older phones take?
1:10 Priya: If someone gives me the device lab for two days, I can finish it. So realistically Thursday of this week.
1:24 Marco: Fine by me. That doesn't move the release if Priya is done by Thursday.
1:34 Dana: Good. So decision, we are targeting release on the sixteenth of December, conditional on the Android 11 tests passing by Thursday. Priya, you own that. Can you confirm the device lab booking today?
1:58 Priya: Yes, I'll book it this afternoon.
2:03 Tom: Can I add something about the release? Marketing wants a week of notice for the announcement email. If we are on the sixteenth, they need the copy by the ninth.
2:25 Dana: Right. Tom, can you write the draft and send it to marketing by the ninth?
2:33 Tom: Yes, I'll have it to them by the ninth. I'll need screenshots from Marco though.
2:44 Marco: I'll export the final screenshots tomorrow and put them in the shared folder.
2:55 Dana: Great. Moving on to bugs. Priya, you triaged the beta feedback, where are we?
3:08 Priya: Fourteen reports came in. Nine are duplicates of the same thing: the progress bar on step three jumps back to the start when you rotate the phone. Two are copy mistakes in the welcome email. Three are new.
3:40 Dana: Let's take the rotation bug first. Marco?
3:45 Marco: I know what causes it. The step state is stored in the screen instead of the session. It is a two hour fix, but it touches the whole flow so I'd want a second pair of eyes on the review.
4:10 Tom: I can review it. I wrote the original step component.
4:18 Dana: Okay. Marco fixes the rotation bug by Friday, Tom reviews it. Priya, the three new ones?
4:32 Priya: One is a crash when the name field has an emoji. One is the password hint text being cut off in German. And one is that the back button on step two skips step one.
5:00 Marco: The emoji crash is serious. I would put that ahead of the release.
5:08 Dana: Agreed. The emoji crash is a blocker for the sixteenth. Marco, you take that one too, in the same branch if you can.
5:22 Marco: Yes, I'll do both. The emoji one first.
5:30 Priya: The German hint text and the back button I can fix myself, they are small. I'll do them by Wednesday next week.
5:47 Dana: And the copy mistakes in the welcome email?
5:52 Tom: Those are mine, I wrote that email. I'll correct them today and re-send the template for review.
6:05 Dana: Good. Now, support cover. Marco is away from the twentieth of December until the sixth of January. Who is on call for the onboarding flow?
6:25 Priya: I did the last rotation, so I'd rather not do the whole three weeks again.
6:33 Tom: I can take the first week and the last week, if Priya takes the middle week. Dana, would you take the week of Christmas?
6:48 Dana: I'd rather not commit to the Christmas week yet, I may be travelling. Let me check and come back to you by Friday.
7:02 Tom: Okay. So Tom first week, Priya the middle, and the Christmas week is open until Dana answers.
7:14 Dana: That's right. I'll post it in the channel once it is settled. Anything else? No. Thanks everyone, that's all.
""", stretch: 4);
}
