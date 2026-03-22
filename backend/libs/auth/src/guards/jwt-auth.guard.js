"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.JwtAuthGuard = void 0;
const common_1 = require("@nestjs/common");
const passport_1 = require("@nestjs/passport");
const core_1 = require("@nestjs/core");
const common_2 = require("@app/common");
const public_decorator_1 = require("../decorators/public.decorator");
let JwtAuthGuard = class JwtAuthGuard extends (0, passport_1.AuthGuard)('jwt') {
    constructor(reflector, contextService) {
        super();
        this.reflector = reflector;
        this.contextService = contextService;
    }
    canActivate(context) {
        const isPublic = this.reflector.getAllAndOverride(public_decorator_1.IS_PUBLIC_KEY, [
            context.getHandler(),
            context.getClass(),
        ]);
        if (isPublic)
            return true;
        return super.canActivate(context);
    }
    handleRequest(err, user, _info, context) {
        if (err || !user) {
            throw err || new common_1.UnauthorizedException('Invalid or missing access token');
        }
        const request = context.switchToHttp().getRequest();
        const typedUser = user;
        this.contextService.set('userId', typedUser.id ?? typedUser.sub);
        this.contextService.set('userName', `${typedUser.firstName ?? ''} ${typedUser.lastName ?? ''}`.trim());
        this.contextService.set('role', typedUser.roles?.[0] ?? '');
        this.contextService.set('ip', request.ip);
        this.contextService.set('userAgent', request.headers['user-agent'] ?? '');
        return user;
    }
};
exports.JwtAuthGuard = JwtAuthGuard;
exports.JwtAuthGuard = JwtAuthGuard = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [core_1.Reflector,
        common_2.RequestContextService])
], JwtAuthGuard);
//# sourceMappingURL=jwt-auth.guard.js.map