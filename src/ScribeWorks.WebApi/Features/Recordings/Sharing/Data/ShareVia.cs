namespace ScribeWorks.WebApi.Features.Recordings.Sharing.Data;

// How a viewer got their share row: the owner added them (Person) or they opened a server-wide link (Link).
public enum ShareVia
{
    Person,
    Link,
}
