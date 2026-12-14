using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.AppCompat.Checks;

namespace ScribeWorks.AppCompat.Spec;

public static class SpecServices
{
    public static IServiceCollection AddSpecCheck(this IServiceCollection services)
        => services.AddSingleton<IPhoneSpec, PhoneSpec>().AddSingleton<ICheck, SpecCheck>();
}
