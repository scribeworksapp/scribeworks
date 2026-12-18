using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

namespace ScribeWorks.WebApi.Infrastructure;

// Domain exceptions thrown by services map to status codes here, so controller
// actions stay one-line delegations with no try/catch.
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method)]
public sealed class ApiExceptionFilterAttribute : ExceptionFilterAttribute
{
    public override void OnException(ExceptionContext context)
    {
        ObjectResult? result = context.Exception switch
        {
            NotFoundException e => new NotFoundObjectResult(new ErrorResponse(e.Message)),
            BadRequestException e => new BadRequestObjectResult(new ErrorResponse(e.Message, e.Field)),
            UnauthorizedException e => new ObjectResult(new ErrorResponse(e.Message)) { StatusCode = StatusCodes.Status401Unauthorized },
            ForbiddenException e => new ObjectResult(new ErrorResponse(e.Message)) { StatusCode = StatusCodes.Status403Forbidden },
            GoneException e => new ObjectResult(new ErrorResponse(e.Message)) { StatusCode = StatusCodes.Status410Gone },
            ConflictException e => new ConflictObjectResult(e.Body ?? new ErrorResponse(e.Message)),
            UnsupportedMediaTypeException e => new ObjectResult(new ErrorResponse(e.Message)) { StatusCode = StatusCodes.Status415UnsupportedMediaType },
            BadGatewayException e => new ObjectResult(new ErrorResponse(e.Message)) { StatusCode = StatusCodes.Status502BadGateway },
            TooManyRequestsException e => new ObjectResult(new ErrorResponse(e.Message)) { StatusCode = StatusCodes.Status429TooManyRequests },
            _ => null,
        };
        if (result == null)
        {
            return;
        }
        context.Result = result;
        context.ExceptionHandled = true;
    }
}
