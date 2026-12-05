# Build from the repo root:  docker build -f control-tower/Dockerfile -t gaia-control-tower .
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY control-tower/ control-tower/
RUN dotnet publish control-tower/src/ControlTower.Api -c Release -o /app

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app .
COPY config/ /config/
ENV Catalog__Path=/config/catalog.json \
    Urls=http://0.0.0.0:5080
EXPOSE 5080
ENTRYPOINT ["dotnet", "ControlTower.Api.dll"]
