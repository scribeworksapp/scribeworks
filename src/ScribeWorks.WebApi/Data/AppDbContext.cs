using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Features.Notes;

namespace ScribeWorks.WebApi.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<Note> Notes => Set<Note>();
}
