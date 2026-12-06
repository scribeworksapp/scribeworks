namespace ScribeWorks.WebApi.Tests.Summaries.RealModel;

// A three-minute note someone leaves for themselves after a site visit, in English and in Thai.
public static class VoiceNoteTranscript
{
    public static RealTranscript English { get; } = RealTranscript.Parse("Plaud · 3 Dec 18:20", "en", "3:05", "Voice note", """
0:00 Okay, note to self, I'm just leaving the Harbour Street flat and I want to get this down before I forget it.
0:11 First thing, the kitchen tap is still dripping. I need to ring the plumber tomorrow morning and ask him to come on Thursday, not Friday, because the tenants move in on Friday.
0:29 Second, the landlord insurance renews at the end of the month. I should compare at least two other quotes before I just let it roll over. Last year it went up by about a tenth for no reason.
0:48 Third idea, not urgent, but I keep thinking about it. The back room has good light. If I took out the old wardrobe it could be a small office, and I could rent it as a two bed with a study for a bit more.
1:12 I should measure the room properly. I think it is about three metres by three and a half, but I'm only guessing.
1:26 Oh, and the keys. I only have two sets and the new tenants need three. Get a third set cut on Wednesday, the hardware shop near the station does it while you wait.
1:47 Also remember to send Priya the meter readings. Electricity was forty-one thousand and some, I wrote it on the back of the receipt, it's in my jacket pocket.
2:08 Right, what else. The hallway paint is scuffed by the door. A tin of white is cheap, so I'll just pick one up when I get the keys, no need to hire anyone.
2:30 And a reminder to email the agent about the inventory. It's due to be signed before the move-in, so that has to go out on Wednesday as well.
2:49 Okay, that's it. Tap, insurance quotes, measure the back room, keys, meter readings to Priya, paint, inventory email. Done.
""");

    public static RealTranscript Thai { get; } = RealTranscript.Parse("Plaud · 3 ธ.ค. 18:20", "th", "3:05", "Voice note", """
0:00 โอเค บันทึกไว้กันลืม ตอนนี้ฉันเพิ่งออกจากห้องที่ถนนฮาร์เบอร์ อยากพูดเก็บไว้ก่อนที่จะลืม
0:11 เรื่องแรก ก๊อกน้ำในครัวยังหยดอยู่ พรุ่งนี้เช้าต้องโทรหาช่างประปา ขอให้มาวันพฤหัสบดี ไม่ใช่วันศุกร์ เพราะผู้เช่าจะย้ายเข้าวันศุกร์
0:29 เรื่องที่สอง ประกันของเจ้าของบ้านจะต่ออายุปลายเดือนนี้ ควรขอใบเสนอราคาจากบริษัทอื่นอย่างน้อยสองที่มาเปรียบเทียบก่อนปล่อยให้ต่อไปเอง ปีที่แล้วราคาขึ้นไปประมาณหนึ่งในสิบโดยไม่มีเหตุผล
0:48 เรื่องที่สาม ไม่รีบ แต่คิดอยู่เรื่อย ห้องด้านหลังแสงดี ถ้ารื้อตู้เสื้อผ้าเก่าออกก็จะเป็นห้องทำงานเล็กๆ ได้ แล้วปล่อยเช่าเป็นสองห้องนอนพร้อมห้องอ่านหนังสือในราคาสูงขึ้นอีกหน่อย
1:12 ต้องวัดห้องให้ดีๆ ฉันคิดว่าน่าจะกว้างประมาณสามเมตรคูณสามเมตรครึ่ง แต่ก็แค่เดา
1:26 อ้อ แล้วก็กุญแจ มีอยู่แค่สองชุด แต่ผู้เช่าใหม่ต้องใช้สามชุด ให้ไปทำชุดที่สามวันพุธ ร้านฮาร์ดแวร์ใกล้สถานีรอทำได้เลย
1:47 อีกอย่าง อย่าลืมส่งเลขมิเตอร์ให้ปริยา ไฟฟ้าสี่หมื่นหนึ่งพันกว่าๆ จดไว้หลังใบเสร็จ อยู่ในกระเป๋าเสื้อแจ็กเก็ต
2:08 แล้วสีทาทางเดินตรงประตูมีรอยถลอก สีขาวกระป๋องเดียวราคาไม่แพง เดี๋ยวซื้อตอนไปทำกุญแจ ไม่ต้องจ้างใคร
2:30 และให้อีเมลหาเอเจนต์เรื่องรายการทรัพย์สิน ต้องเซ็นก่อนย้ายเข้า ก็ต้องส่งวันพุธเหมือนกัน
2:49 โอเค แค่นี้ ก๊อกน้ำ เทียบราคาประกัน วัดห้องด้านหลัง กุญแจ ส่งเลขมิเตอร์ให้ปริยา ทาสี อีเมลรายการทรัพย์สิน เสร็จ
""");
}
