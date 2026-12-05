using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.DeviceSessions.Data;
using ScribeWorks.WebApi.Features.Recordings.Data;

namespace ScribeWorks.WebApi.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();

    public DbSet<DeviceSession> DeviceSessions => Set<DeviceSession>();

    public DbSet<DeviceSignInCode> DeviceSignInCodes => Set<DeviceSignInCode>();

    public DbSet<Recording> Recordings => Set<Recording>();

    public DbSet<RecordingSegment> RecordingSegments => Set<RecordingSegment>();

    protected override void OnModelCreating(ModelBuilder modelBuilder) =>
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(AppDbContext).Assembly);
}
